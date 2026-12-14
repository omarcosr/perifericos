import { createTheme, darkTheme, lightTheme } from "@tarve/core";

export const panelTheme = {
  dark: createTheme({ colors: {
    background: "#141515", card: "#191a1b", foreground: "#f5f7fa", muted: "#323232", mutedForeground: "#bfc0c0",
    input: "#171717", border: "#393939", disabled: "#323232", disabledForeground: "#aab2ba", placeholder: "#a4a4a0",
    scrollbar: "#646461", success: "#bcf48e", destructiveText: "#ffabad",
    primary: "#b6e5bf", primaryForeground: "#102619", primaryHover: "#caf0d1", primaryActive: "#9ed4aa",
    secondary: "#252a30", secondaryForeground: "#f6f6f4", secondaryHover: "#383838", secondaryActive: "#454545",
    ring: "#ededeb", selection: "#474745",
  } }, darkTheme),
  light: createTheme({ colors: {
    background: "#ffffff", card: "#ffffff", foreground: "#20211f", muted: "#ebe9e4", mutedForeground: "#595b58",
    input: "#f6f8fa", border: "#d9d7d1", disabled: "#e8edf1", disabledForeground: "#606975", placeholder: "#666662",
    scrollbar: "#777774", success: "#127051", destructiveText: "#9d2c38",
    primary: "#22704f", primaryForeground: "#ffffff", primaryHover: "#1b6144", primaryActive: "#154b35",
    secondary: "#e7e7e3", secondaryForeground: "#181818", secondaryHover: "#deded8", secondaryActive: "#d4d4cd",
    ring: "#222222", selection: "#d7d7d1",
  } }, lightTheme),
};
