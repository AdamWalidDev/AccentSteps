import { useEffect, useRef, useState } from "react"
import { sceneFor } from "./lessonScenes"
import { animateScene } from "./sceneMotion"

export default function LessonArtwork({ image }: { image: string }) {
    const canvas = useRef<HTMLCanvasElement>(null)
    const [loaded, setLoaded] = useState(false)
    const draw = sceneFor(image)

    useEffect(() => {
        if (loaded && draw && canvas.current) return animateScene(canvas.current, draw)
    }, [loaded, draw])

    return (
        <div className="lesson-art" aria-hidden="true">
            <div className="lesson-picture">
                <img src={`/images/${image}`} alt="" onLoad={() => setLoaded(true)} />
                {draw && <canvas ref={canvas} />}
            </div>
        </div>
    )
}
