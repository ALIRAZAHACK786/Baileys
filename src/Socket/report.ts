import { Boom } from '@hapi/boom'
import type { SocketConfig } from '../Types'
import {
	isHostedLidUser,
	isHostedPnUser,
	isLidUser,
	isPnUser,
	jidNormalizedUser,
	type BinaryNode
} from '../WABinary'
import { makeCommunitiesSocket } from './communities'

// WhatsApp's spam-report entry point for a 1:1 chat — the
// "Report" row in the chat overflow menu. The server only
// accepts flows from its own list.
export const DEFAULT_REPORT_FLOW = 'overflow_menu_report'

// A user report is one IQ set to s.whatsapp.net in the spam
// namespace. There is no reason field on the wire for ordinary
// user reports — only the entry-point flow — so this method
// takes no reason and sends none.
export const buildReportSpamNode = (jid: string, flow: string): BinaryNode => ({
	tag: 'iq',
	attrs: {
		type: 'set',
		to: 's.whatsapp.net',
		xmlns: 'spam'
	},
	content: [
		{
			tag: 'spam_list',
			attrs: {
				jid,
				spam_flow: flow
			}
		}
	]
})

export const normalizeReportJid = (jid: string): string => {
	if (typeof jid !== 'string' || !jid.trim()) {
		throw new Boom('Invalid user jid for report: jid is empty', { statusCode: 400 })
	}

	// A bare number must be a phone number: anything else would
	// still normalize once a server is appended, so check first.
	if (!jid.includes('@')) {
		const digits = jid.replace(/^\+/, '')
		if (!/^\d{7,15}$/.test(digits)) {
			throw new Boom(`Invalid user jid for report: ${jid}`, { statusCode: 400 })
		}

		return `${digits}@s.whatsapp.net`
	}

	const normalized = jidNormalizedUser(jid)
	if (
		!normalized ||
		(!isPnUser(normalized) && !isLidUser(normalized) && !isHostedPnUser(normalized) && !isHostedLidUser(normalized))
	) {
		throw new Boom(`Invalid user jid for report: ${jid}`, { statusCode: 400 })
	}

	return normalized
}

export const makeReportSocket = (config: SocketConfig) => {
	const sock = makeCommunitiesSocket(config)
	const { query } = sock

	/** Report a user to WhatsApp (spam). One IQ set, xmlns spam. */
	const reportSpam = async (jid: string, flow: string = DEFAULT_REPORT_FLOW) => {
		const targetJid = normalizeReportJid(jid)
		const useFlow = flow && flow.trim() ? flow : DEFAULT_REPORT_FLOW
		const node = await query(buildReportSpamNode(targetJid, useFlow))
		return { jid: targetJid, flow: useFlow, reported: true, node }
	}

	return {
		...sock,
		reportSpam
	}
}

export type ReportSocket = ReturnType<typeof makeReportSocket>
