import { Boom } from '@hapi/boom'
import { unlink } from 'fs/promises'
import { proto } from 'protococktail'
import type { SocketConfig } from '../Types'
import type { ChatThemeSettingArg, ChatThemeSettingInput } from '../Types/ChatTheme'
import { encryptedStream } from '../Utils/messages-media'
import { makeReportSocket } from './report'

/** Preset colour schemes WhatsApp's own theme picker offers. */
export const CHAT_THEMES = [
	'Default-Blue@Minimal',
	'Default-Blue@Tonal@Minimal',
	'Emerald@Minimal',
	'Emerald@Tonal@Minimal',
	'Pink@Minimal',
	'Red@Minimal',
	'Royal-Blue@Minimal',
	'Tyrian-Purple@Minimal',
	'WhatsApp-Green@Minimal'
] as const

export const buildChatThemeMessage = (setting: ChatThemeSettingInput): proto.IMessage => ({
	protocolMessage: {
		type: proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING,
		chatThemeSetting: {
			settingTimestampMs: setting.settingTimestampMs ?? Date.now(),
			clearTheme: setting.clearTheme,
			colorSchemeId: setting.colorSchemeId,
			solidColor: setting.solidColor,
			customImage: setting.customImage
		}
	}
})

const normalizeSetting = (setting: ChatThemeSettingArg): ChatThemeSettingInput =>
	typeof setting === 'string' ? { colorSchemeId: setting } : setting

export const makeChatThemeSocket = (config: SocketConfig) => {
	const sock = makeReportSocket(config)
	const { relayMessage, waUploadToServer } = sock

	/** Apply a preset theme id or a full theme setting to a chat. */
	const setChatTheme = async (jid: string, setting: ChatThemeSettingArg): Promise<string> => {
		if (!jid) {
			throw new Boom('setChatTheme: jid is required', { statusCode: 400 })
		}

		return relayMessage(jid, buildChatThemeMessage(normalizeSetting(setting)), {
			additionalAttributes: { type: 'media' }
		})
	}

	/** Clear the chat theme, back to the default bubbles and background. */
	const clearChatTheme = async (jid: string): Promise<string> => setChatTheme(jid, { clearTheme: true })

	/** Upload an image and set it as the chat wallpaper. */
	const setChatWallpaperFromImage = async (jid: string, image: Buffer | Uint8Array): Promise<string> => {
		if (!jid) {
			throw new Boom('setChatWallpaperFromImage: jid is required', { statusCode: 400 })
		}

		if (!image?.length) {
			throw new Boom('setChatWallpaperFromImage: image is required', { statusCode: 400 })
		}

		// Wallpaper media has its own HKDF keys; a reference borrowed from a
		// normal chat image is silently ignored by clients.
		const { encFilePath, mediaKey, fileEncSha256, fileSha256 } = await encryptedStream(
			Buffer.from(image),
			'chat-wallpaper-image',
			{ logger: config.logger }
		)
		try {
			const { directPath } = await waUploadToServer(encFilePath, {
				mediaType: 'chat-wallpaper-image',
				fileEncSha256B64: fileEncSha256.toString('base64')
			})
			if (!directPath) {
				throw new Boom('chat wallpaper upload returned no direct path', { statusCode: 502 })
			}

			return setChatTheme(jid, { customImage: { directPath, mediaKey, fileEncSha256, fileSha256 } })
		} finally {
			await unlink(encFilePath).catch(() => {})
		}
	}

	return {
		...sock,
		setChatTheme,
		clearChatTheme,
		setChatWallpaperFromImage
	}
}

export type ChatThemeSocket = ReturnType<typeof makeChatThemeSocket>
