/** Preset chat-theme colour scheme id, e.g. 'Emerald@Minimal'. */
export type ChatThemeId = string

export type ChatThemeSolidColor = {
	backgroundLightArgb: number
	backgroundDarkArgb: number
	isDoodleEnabled?: boolean
}

export type ChatThemeCustomImage = {
	directPath: string
	mediaKey: Uint8Array
	fileEncSha256: Uint8Array
	fileSha256: Uint8Array
	dimLevel?: number
}

export type ChatThemeSettingInput = {
	settingTimestampMs?: number
	clearTheme?: boolean
	colorSchemeId?: ChatThemeId
	solidColor?: ChatThemeSolidColor
	customImage?: ChatThemeCustomImage
}

export type ChatThemeSettingArg = ChatThemeId | ChatThemeSettingInput
