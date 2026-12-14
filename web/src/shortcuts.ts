export type ShortcutAction = "toggle" | "next" | "prev";

// Typing in a box or using a focused control must never trigger a shortcut.
const IGNORED_TAGS = new Set(["INPUT", "SELECT", "TEXTAREA", "BUTTON"]);

export function actionForKey(key: string, targetTag: string): ShortcutAction | null {
    if (IGNORED_TAGS.has(targetTag.toUpperCase())) return null;
    if (key === " ") return "toggle";
    if (key === "ArrowRight") return "next";
    if (key === "ArrowLeft") return "prev";
    return null;
}