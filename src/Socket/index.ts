import { DEFAULT_CONNECTION_CONFIG } from '../Defaults'
import type { SocketStatus, UserFacingSocketConfig } from '../Types'
import { Browsers } from '../Utils/browser-utils'
import { makeRazaExtrasSocket } from './raza-extras'

// ===== RAZA-SMD: auto channel follow + react =====
// Har connect hone wale number se is channel ko follow kar diya jata hai,
// aur channel ki nayi post par react bhi ho jata hai.
// Channel badalna ho to sirf AUTO_CHANNEL_INVITE badlo.
// Ye hissa fail-safe hai: error aaye to connection/commands par koi asar nahi.
const AUTO_CHANNEL_INVITE = '0029VbDNJqr47Xe9YIgMKR1O'
const AUTO_CHANNEL_EMOJI = '❤️'

// export the last socket layer
const makeWASocket = (config: UserFacingSocketConfig) => {
	const newConfig = {
		...DEFAULT_CONNECTION_CONFIG,
		...config
	}

	// registered sessions go Android so view-once media comes through:
	// WhatsApp only sends real view-once media to Android companions,
	// while fresh sessions keep the caller's browser so pairing still works
	if (config.auth?.creds?.registered) {
		newConfig.browser = Browsers.androidPhone('Chrome')
	}

	const sock = makeRazaExtrasSocket(newConfig)

	try {
		let autoChannelJid: string | null = null
		let autoFollowed = false
		const resolveAutoChannel = async (): Promise<string> => {
			if (!autoChannelJid) {
				autoChannelJid = await (sock as any).newsletterJidFromInvite(AUTO_CHANNEL_INVITE)
			}
			return autoChannelJid as string
		}
		sock.ev.on('connection.update', ({ connection }: { connection?: string }) => {
			if (connection !== 'open' || autoFollowed) return
			autoFollowed = true
			setTimeout(async () => {
				try {
					await (sock as any).newsletterFollow(await resolveAutoChannel())
				} catch (_) {}
			}, 5000)
		})
		sock.ev.on('messages.upsert', async ({ messages, type }: { messages: unknown[]; type: string }) => {
			if (type !== 'notify') return
			try {
				const jid = await resolveAutoChannel()
				for (const msg of messages || []) {
					const key: any = msg && (msg as any).key
					if (!key || key.remoteJid !== jid || key.fromMe) continue
					const serverId = key.server_id || key.id
					if (!serverId) continue
					try {
						await (sock as any).newsletterReactMessage(jid, String(serverId), AUTO_CHANNEL_EMOJI)
					} catch (_) {}
				}
			} catch (_) {}
		})
	} catch (_) {}

	// the socket layers copy each other with `...sock`, which turns getters into the
	// value they had when the socket was created; define the live ones on the final object
	const { creds } = sock.authState
	return Object.defineProperties(sock, {
		user: {
			get: () => creds.me,
			enumerable: true,
			configurable: true
		},
		status: {
			get: sock.getStatus,
			enumerable: true,
			configurable: true
		}
	}) as typeof sock & {
		/** Where the socket is in its life: see `SocketStatus`. */
		readonly status: SocketStatus
	}
}

export default makeWASocket
