import { useSyncExternalStore } from "react"

const desktop = window.matchMedia("(min-width: 800px)")

function subscribeToLayout(update: () => void) {
	desktop.addEventListener("change", update)
	return () => desktop.removeEventListener("change", update)
}

export function useDesktopLayout() {
	return useSyncExternalStore(subscribeToLayout, () => desktop.matches)
}
