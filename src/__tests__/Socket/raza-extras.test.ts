import { buildButtonsContent, buildCallOfferNode } from '../../Socket/raza-extras'

describe('sendButtons content', () => {
	it('1-3 buttons become native flow', () => {
		const c: any = buildButtonsContent({ body: 'hi', buttons: [{ id: 'a', text: 'A' }, { text: 'Site', url: 'https://x' }] })
		expect(c.interactive.nativeFlow.buttons).toEqual([
			{ type: 'quick_reply', id: 'a', text: 'A' },
			{ type: 'cta_url', text: 'Site', url: 'https://x' }
		])
	})
	it('more than 3 buttons become a list', () => {
		const c: any = buildButtonsContent({
			body: 'hi',
			buttons: [1, 2, 3, 4].map(n => ({ id: String(n), text: 'B' + n }))
		})
		expect(c.list.sections[0].rows).toHaveLength(4)
	})
	it('empty buttons throw', () => {
		expect(() => buildButtonsContent({ body: 'hi', buttons: [] })).toThrow()
	})
})

describe('call offer node', () => {
	it('audio offer has no video node, video offer has one', () => {
		const a: any = buildCallOfferNode('1@s.whatsapp.net', '2@s.whatsapp.net', 'ABC', false)
		expect(a.content[0].content.map((n: any) => n.tag)).toEqual(['audio', 'capability'])
		const v: any = buildCallOfferNode('1@s.whatsapp.net', '2@s.whatsapp.net', 'ABC', true)
		expect(v.content[0].content.map((n: any) => n.tag)).toEqual(['audio', 'video', 'capability'])
	})
})
