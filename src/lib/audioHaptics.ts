/**
 * Audio-haptics — the WebAudio sonar and gamepad haptic channel behind the
 * screen-reader 3D structure explorer (A11Y): a tiny "feel the body without
 * raycasting" vocabulary. Every call is guarded and no-ops silently when
 * the browser lacks the API (no WebAudio, no gamepad) so the explorer can
 * always call them.
 */

/** The shared AudioContext — created lazily on the first sonar call (a user
 *  gesture is required before audio may start; the explorer only opens on a
 *  click, which satisfies the autoplay policy). */
let ctx: AudioContext | null = null

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    ctx ??= new Ctor()
    // a suspended context (created before any gesture) resumes now — the
    // sonar is only ever triggered from interaction-driven paths
    if (ctx.state === "suspended") void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

/**
 * SonarBeep — one positional blip: a sine oscillator panned across the
 * stereo field with a quick attack/decay envelope so a sweep of beeps reads
 * as distinct taps, not a drone.
 *
 * @param freqHz  tone frequency in hertz (the explorer maps body height to pitch)
 * @param panX    -1 (full left) … +1 (full right) — body left/right
 * @param volume  0…1 output level
 * @param ms      envelope length in milliseconds
 */
export function SonarBeep(freqHz: number, panX: number, volume: number, ms: number): void {
  const ac = audioContext()
  if (!ac) return
  try {
    const osc = ac.createOscillator()
    const panner = ac.createStereoPanner()
    const gain = ac.createGain()
    osc.type = "sine"
    osc.frequency.value = freqHz
    panner.pan.value = Math.min(1, Math.max(-1, panX))
    const now = ac.currentTime
    const vol = Math.min(1, Math.max(0, volume))
    // a 12 ms attack and an exponential decay — the sonar "tap" shape
    const attack = 0.012
    const dur = Math.max(0.03, ms / 1000)
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(vol * 0.22, now + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    osc.connect(panner).connect(gain).connect(ac.destination)
    osc.start(now)
    osc.stop(now + dur + 0.02)
  } catch {
    /* a blocked or torn-down context — the sonar simply stays silent */
  }
}

/**
 * PingStructure — the audio-haptic probe of one grid cell: pitch encodes the
 * body-height band (low = feet, high = head), pan encodes body left/right
 * and the volume encodes proximity (front parts are louder than deep ones).
 *
 * @param dir   normalized cell position: x 0…1 (left…right), y 0…1 (feet…head)
 * @param depth 0…1 proximity of the probed part (1 = front-most surface)
 */
export function PingStructure(dir: { x: number; y: number }, depth: number): void {
  // the body-height band maps onto a 220–880 Hz two-octave range
  const freqHz = 220 + 660 * Math.min(1, Math.max(0, dir.y))
  // pan covers the full stereo field across the body's left-right span
  const panX = Math.min(1, Math.max(0, dir.x)) * 2 - 1
  // proximity carries the volume: front structures ping at full strength,
  // deep ones whisper (0.15 floor so every cell is still audible)
  const volume = 0.15 + 0.85 * Math.min(1, Math.max(0, depth))
  SonarBeep(freqHz, panX, volume, 140)
}

/**
 * HapticPulse — a rumble on the FIRST connected gamepad's dual-rumble
 * actuator (the handheld "feel" companion of the sonar ping). Guarded to a
 * silent no-op without a gamepad or vibration support.
 *
 * @param strength 0…1 pulse intensity
 */
export function HapticPulse(strength: number): void {
  try {
    if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return
    const pads = navigator.getGamepads()
    for (const pad of pads) {
      const actuator = (pad as Gamepad & {
        vibrationActuator?: { playEffect: (type: string, opts: Record<string, number>) => Promise<string> }
      })?.vibrationActuator
      if (!actuator) continue
      const s = Math.min(1, Math.max(0, strength))
      // dual-rumble: a short strong-weak beat scaled by the strength
      void actuator.playEffect("dual-rumble", {
        startDelay: 0,
        duration: Math.round(90 + 160 * s),
        weakMagnitude: Math.round(s * 0.4 * 255),
        strongMagnitude: Math.round(s * 255),
      }).catch(() => {
        /* the pad may have disconnected mid-pulse — nothing to recover */
      })
      return
    }
  } catch {
    /* gamepad APIs can throw on exotic engines — haptics are a bonus */
  }
}

// ——— the mobile vibration channel ———————————————————————————————————
// Haptics are their OWN channel: the reduced-motion preference never mutes
// them (a vibration is not motion on screen), so the channel carries a
// dedicated session-level switch instead, default-armed.

/** Whether the mobile vibration channel is armed (session-level, default on). */
let hapticsEnabled = true

/** Arm or mute the mobile vibration channel for this app session. */
export function SetHapticsEnabled(on: boolean): void {
  hapticsEnabled = on
}

/** True when the mobile vibration channel is armed. */
export function HapticsEnabled(): boolean {
  return hapticsEnabled
}

/**
 * MobileHapticPulse — a Vibration API pattern on phones and other handhelds
 * (the gamepad rumble's pocket-sized sibling). Guarded to a silent no-op on
 * desktops, iOS Safari and every engine without navigator.vibrate, and
 * fully muted while the haptics channel switch is off.
 *
 * @param pattern one duration in ms, or an on/off array of durations
 */
export function MobileHapticPulse(pattern: number | number[]): void {
  try {
    if (!hapticsEnabled) return
    if (typeof navigator === "undefined" || !("vibrate" in navigator)) return
    const vibrate = (navigator as Navigator & { vibrate?: (p: number | number[]) => boolean }).vibrate
    if (typeof vibrate !== "function") return
    vibrate(pattern)
  } catch {
    /* some engines throw on the vibrate permission probe — a bonus channel */
  }
}
