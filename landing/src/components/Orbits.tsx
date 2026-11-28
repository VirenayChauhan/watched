import type { CSSProperties } from "react";
import { AVATARS, ORBITS } from "../data";
import { useCountUp } from "../hooks/useCountUp";

/**
 * Four rings, each spinning at its own speed, with avatars riding them.
 *
 * Two nested transforms keep the avatars upright without giving up the orbit:
 * `.avatar-slot` is the fixed placement (rotate + translate to the radius), and
 * `.avatar-spin` runs the exact same duration in reverse, so the parent's
 * rotation is cancelled on the image while the position still travels.
 */
export function Orbits() {
  const specialists = useCountUp({ to: 20, duration: 2000, delay: 1200 });

  return (
    <div className="circles-frame">
      <div className="circles">
        {ORBITS.map((orbit) => (
          <div
            key={orbit.id}
            className="orbit"
            style={{ "--orbit-size": `${orbit.size}px` } as CSSProperties}
          >
            <span className="orbit-ring" aria-hidden="true" />

            <div
              className={`orbit-spin orbit-spin--${orbit.direction === "left" ? "ccw" : "cw"}`}
              style={{ "--orbit-duration": `${orbit.duration}s` } as CSSProperties}
            >
              {AVATARS.filter((avatar) => avatar.orbit === orbit.id).map((avatar) => (
                <span
                  key={avatar.src}
                  className="avatar-slot"
                  style={
                    {
                      "--angle": `${avatar.angle}deg`,
                      "--radius": `${avatar.radius}px`,
                      "--spin-duration": `${orbit.duration}s`,
                    } as CSSProperties
                  }
                >
                  <span className="avatar-spin">
                    <img
                      className="avatar-img"
                      src={avatar.src}
                      alt=""
                      width={avatar.size}
                      height={avatar.size}
                      data-glow={avatar.glow}
                      style={{
                        width: avatar.size,
                        height: avatar.size,
                        borderRadius:
                          avatar.shape === "round" ? "50%" : avatar.orbit === 4 ? 24 : 20,
                        animationDelay: `${avatar.delay}s`,
                      }}
                    />
                  </span>
                </span>
              ))}
            </div>
          </div>
        ))}

        <div className="orbit-center">
          <div className="orbit-count">
            {specialists}k<span className="orbit-plus">+</span>
          </div>
          <div className="orbit-label">Specialists</div>
        </div>
      </div>
    </div>
  );
}
