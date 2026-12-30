import { Boom } from '@hapi/boom'
import { randomBytes } from 'crypto'
import type { SocketConfig } from '../Types'
import type { NativeFlowButton } from '../Types/Interactive'
import { isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidNormalizedUser } from '../WABinary/jid-utils'
import { makeChatThemeSocket } from './chat-theme'

export type RazaButton =
	| { id: string; text: string }
	| { text: string; url: string }
	| { text: string; copyCode: string }
	| { text: string; phoneNumber: string }

export type SendButtonsOptions = {
	body: string
	footer?: string
	title?: string
	buttonText?: string
	buttons: RazaButton[]
	quoted?: unknown
}

const toNativeFlow = (b: RazaButton): NativeFlowButton => {
	if ('url' in b) return { type: 'cta_url', text: b.text, url: b.url }
	if ('copyCode' in b) return { type: 'cta_copy', text: b.text, code: b.copyCode }
	if ('phoneNumber' in b) return { type: 'cta_call', text: b.text, phoneNumber: b.phoneNumber }
	return { type: 'quick_reply', id: b.id, text: b.text }
}

/** Pure builder so the button/list choice can be unit-tested without a socket. */
export const buildButtonsContent = (options: SendButtonsOptions) => {
	if (!options.buttons?.length) throw new Boom('sendButtons: buttons must not be empty', { statusCode: 400 })
	if (!options.body) throw new Boom('sendButtons: body is required', { statusCode: 400 })
	// 1-3 buttons render as real buttons in 1:1 (native flow quick-reply/CTA);
	// more than 3 become a single-select list every client shows.
	if (options.buttons.length <= 3) {
		return {
			interactive: {
				body: options.body,
				footer: options.footer,
				header: options.title ? { title: options.title } : undefined,
				nativeFlow: { buttons: options.buttons.map(toNativeFlow) }
			}
		}
	}
	return {
		list: {
			body: options.body,
			footer: options.footer,
			title: options.title,
			buttonText: options.buttonText || 'Select',
			sections: [
				{
					title: options.title || 'Options',
					rows: options.buttons.map((b, i) => ({
						id: 'id' in b ? b.id : `btn_${i + 1}`,
						title: b.text,
						description: 'url' in b ? b.url : undefined
					}))
				}
			]
		}
	}
}

export const buildCallOfferNode = (to: string, from: string, callId: string, video: boolean) => ({
	tag: 'call',
	attrs: { to, id: callId },
	content: [
		{
			tag: 'offer',
			attrs: { 'call-id': callId, 'call-creator': from },
			content: [
				{ tag: 'audio', attrs: { enc: 'opus', rate: '16000' } },
				...(video ? [{ tag: 'video', attrs: { enc: 'h264', orientation: '0' } }] : []),
				{ tag: 'capability', attrs: { ver: '1' }, content: Buffer.from([1, 5, 247, 9, 228, 250, 1]) }
			]
		}
	]
})

export const makeRazaExtrasSocket = (config: SocketConfig) => {
	const sock: any = makeChatThemeSocket(config)

	/** Private/group buttons: 1-3 real buttons, more than 3 a list. */
	const sendButtons = async (jid: string, options: SendButtonsOptions) => {
		if (!jid) throw new Boom('sendButtons: jid is required', { statusCode: 400 })
		return sock.sendMessage(jid, buildButtonsContent(options), options.quoted ? { quoted: options.quoted } : undefined)
	}

	const sendList = async (
		jid: string,
		options: { body: string; buttonText: string; title?: string; footer?: string; sections: unknown[]; quoted?: unknown }
	) => sock.sendMessage(jid, { list: options }, options.quoted ? { quoted: options.quoted } : undefined)

	/** LID <-> phone number. Returns { lid, phoneNumber }, unmapped side undefined. */
	const findUserId = async (pnLid: string): Promise<{ lid?: string; phoneNumber?: string }> => {
		const normalized = jidNormalizedUser(pnLid.includes('@') ? pnLid : `${pnLid.replace(/\D/g, '')}@s.whatsapp.net`)
		const lidMapping = sock.signalRepository?.lidMapping
		if (isPnUser(normalized) || isHostedPnUser(normalized)) {
			return { phoneNumber: normalized, lid: (await lidMapping?.getLIDForPN(normalized)) ?? undefined }
		}
		if (isLidUser(normalized) || isHostedLidUser(normalized)) {
			return { lid: normalized, phoneNumber: (await lidMapping?.getPNForLID(normalized)) ?? undefined }
		}
		throw new Boom('findUserId: invalid id input', { statusCode: 400 })
	}

	/**
	 * Start an audio/video call (signaling offer).
	 * NOTE: voice/video media itself needs a VoIP media engine + open inbound
	 * UDP + ffmpeg on the host; on Railway/Vercel only the invite/ring goes
	 * out, media will not flow. Returns the call id for endCall().
	 */
	const startCall = async (jid: string, options: { video?: boolean } = {}): Promise<string> => {
		const me = sock.authState?.creds?.me?.id
		if (!me) throw new Boom('startCall: not logged in', { statusCode: 401 })
		if (!jid) throw new Boom('startCall: jid is required', { statusCode: 400 })
		const to = jid.includes('@') ? jid : `${jid.replace(/\D/g, '')}@s.whatsapp.net`
		const callId = randomBytes(16).toString('hex').toUpperCase()
		await sock.sendNode(buildCallOfferNode(to, me, callId, !!options.video))
		return callId
	}

	const endCall = async (jid: string, callId: string) => {
		const me = sock.authState?.creds?.me?.id
		if (!me) throw new Boom('endCall: not logged in', { statusCode: 401 })
		await sock.sendNode({
			tag: 'call',
			attrs: { to: jid, id: callId },
			content: [{ tag: 'terminate', attrs: { 'call-id': callId, 'call-creator': me } }]
		})
	}

	return { ...sock, sendButtons, sendList, findUserId, startCall, endCall }
}

export type RazaExtrasSocket = ReturnType<typeof makeRazaExtrasSocket>
