import { createTheme, darkTheme, lightTheme } from "@tarve/core";

export const panelTheme = {
  dark: createTheme({ colors: {
    background: "#141515", card: "#191a1b", foreground: "#f5f7fa", muted: "#323232", mutedForeground: "#bfc0c0",
    input: "#171717", border: "#393939", disabled: "#323232", disabledForeground: "#aab2ba", placeholder: "#a4a4a0",
    scrollbar: "#646461", success: "#bcf48e", destructiveText: "#ffabad",
    primary: "#f4f4f1", primaryForeground: "#141414", primaryHover: "#ffffff", primaryActive: "#d9d9d5",
    secondary: "#252a30", secondaryForeground: "#f6f6f4", secondaryHover: "#383838", secondaryActive: "#454545",
    ring: "#ededeb", selection: "#474745",
  } }, darkTheme),
  light: createTheme({ colors: {
    background: "#ffffff", card: "#ffffff", foreground: "#20211f", muted: "#ebe9e4", mutedForeground: "#595b58",
    input: "#f6f8fa", border: "#d9d7d1", disabled: "#e8edf1", disabledForeground: "#606975", placeholder: "#666662",
    scrollbar: "#777774", success: "#127051", destructiveText: "#9d2c38",
    primary: "#1a1a1a", primaryForeground: "#ffffff", primaryHover: "#303030", primaryActive: "#000000",
    secondary: "#e7e7e3", secondaryForeground: "#181818", secondaryHover: "#deded8", secondaryActive: "#d4d4cd",
    ring: "#222222", selection: "#d7d7d1",
  } }, lightTheme),
};
