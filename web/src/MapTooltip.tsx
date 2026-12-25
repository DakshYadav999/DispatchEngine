import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function MapTooltip({ label, help, children, className = "" }: {
    label: string; help: string; children: ReactNode; className?: string;
}) {
    const ref = useRef<HTMLButtonElement>(null);
    const pointerType = useRef("mouse");
    const id = useId();
    const [hover, setHover] = useState(false);
    const [focus, setFocus] = useState(false);
    const [pinned, setPinned] = useState(false);
    const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number }>({ left: 0, top: 0 });
    const open = hover || focus || pinned;
    useEffect(() => {
        if (!open) return;
        const locate = () => {
            const r = ref.current?.getBoundingClientRect();
            if (!r) return;
            const left = Math.max(8, Math.min(r.left, window.innerWidth - 228));
            setPosition(r.top > 120 ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
        };
        locate();
        const outside = (e: PointerEvent) => {
            if (!ref.current?.contains(e.target as Node)) { setPinned(false); setFocus(false); setHover(false); }
        };
        document.addEventListener("pointerdown", outside);
        window.addEventListener("resize", locate);
        window.addEventListener("scroll", locate, true);
        return () => {
            document.removeEventListener("pointerdown", outside);
            window.removeEventListener("resize", locate); window.removeEventListener("scroll", locate, true);
        };
    }, [open]);
    return <>
        <button ref={ref} type="button" className={className} aria-label={label} aria-describedby={open ? id : undefined}
            onPointerDown={e => { pointerType.current = e.pointerType; }}
            onPointerEnter={e => { if (e.pointerType === "mouse") setHover(true); }}
            onPointerLeave={() => setHover(false)}
            onFocus={e => { if (e.currentTarget.matches(":focus-visible")) setFocus(true); }}
            onBlur={() => { setFocus(false); setPinned(false); }}
            onKeyDown={e => { if (e.key === "Escape") { setFocus(false); setPinned(false); setHover(false); } }}
            onClick={() => { if (pointerType.current !== "mouse") setPinned(p => !p); }}>{children}</button>
        {open && createPortal(<span id={id} role="tooltip" className="map-tooltip" style={position}>{help}</span>, document.body)}
    </>;
}
