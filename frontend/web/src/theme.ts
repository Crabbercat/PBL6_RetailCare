import colors from '../../constants/app_colors.json';

export type ThemeMode = 'light' | 'dark';

const { default: defaultMode, storageKey } = colors.themeMode;

// Phòng trường hợp file JSON bị gõ nhầm "##FCFCFC"
const normalizeHex = (value: string) => value.replace(/^#+/, '#');

// surfaceSecondary -> --color-surface-secondary
const toCssVar = (key: string) =>
	`--color-${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`;

	export function getStoredTheme(): ThemeMode {
	try {
		const saved = localStorage.getItem(storageKey);
		if (saved === 'light' || saved === 'dark') return saved;
	} catch {
		/* localStorage không khả dụng */
	}
	return defaultMode as ThemeMode;
}

export function applyTheme(mode: ThemeMode) {
	const root = document.documentElement;
	Object.entries(colors.themes[mode].colors).forEach(([key, value]) => {
		root.style.setProperty(toCssVar(key), normalizeHex(value));
	});
	root.dataset.theme = mode;
	root.style.colorScheme = mode;
	try {
		localStorage.setItem(storageKey, mode);
	} catch {
		/* bỏ qua */
	}
}
