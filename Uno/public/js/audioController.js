/**
 * audioController.js
 * Manages all game sound effects using Howler.js.
 * Sounds are synthesized via Web Audio API oscillators since we have no audio files.
 */

/**
 * Creates a synthesized sound using Web Audio API.
 * Howler.js is used for management; raw WebAudio for synthesis.
 */
class AudioController {
    constructor() {
        this._ctx = null;
        this._muted = false;
    }

    /** Lazily initialize AudioContext on first user interaction. */
    _getCtx() {
        if (!this._ctx) {
            this._ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this._ctx.state === 'suspended') {
            this._ctx.resume();
        }
        return this._ctx;
    }

    /** Master mute toggle. */
    toggleMute() {
        this._muted = !this._muted;
        return this._muted;
    }

    /**
     * Plays a synthesized sound effect.
     * @param {string} type - Sound type identifier.
     */
    play(type) {
        if (this._muted) return;
        try {
            const ctx = this._getCtx();
            switch (type) {
                case 'draw2': this._playDraw2(ctx); break;
                case 'draw6': this._playDraw6(ctx); break;
                case 'draw10': this._playDraw10(ctx); break;
                case 'reverse': this._playReverse(ctx); break;
                case 'skip': this._playSkip(ctx); break;
                case 'wild': this._playWild(ctx); break;
                case 'card': this._playCard(ctx); break;
                case 'uno': this._playUno(ctx); break;
                case 'win': this._playWin(ctx); break;
                case 'draw': this._playDrawSingle(ctx); break;
                case 'error': this._playError(ctx); break;
                default: break;
            }
        } catch (e) {
            // Silently fail – audio should never crash the game
        }
    }

    /** +2: Sharp electric crackle */
    _playDraw2(ctx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const dist = ctx.createWaveShaper();
        dist.curve = this._makeDistortionCurve(200);
        osc.connect(dist); dist.connect(gain); gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.1);
        osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.25);
        gain.gain.setValueAtTime(0.4, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.3);
    }

    /** +6: Heavy impact thud + distortion */
    _playDraw6(ctx) {
        // Sub bass thud
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.connect(gain1); gain1.connect(ctx.destination);
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(120, ctx.currentTime);
        osc1.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.5);
        gain1.gain.setValueAtTime(0.7, ctx.currentTime);
        gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
        osc1.start(ctx.currentTime); osc1.stop(ctx.currentTime + 0.5);

        // Electric crack on top
        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        const dist = ctx.createWaveShaper();
        dist.curve = this._makeDistortionCurve(400);
        osc2.connect(dist); dist.connect(gain2); gain2.connect(ctx.destination);
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(800, ctx.currentTime);
        gain2.gain.setValueAtTime(0.3, ctx.currentTime);
        gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
        osc2.start(ctx.currentTime); osc2.stop(ctx.currentTime + 0.15);
    }

    /** +10 No Mercy: Deep bass explosion */
    _playDraw10(ctx) {
        const t = ctx.currentTime;
        // Deep rumble
        const noise = ctx.createOscillator();
        const noiseGain = ctx.createGain();
        noise.connect(noiseGain); noiseGain.connect(ctx.destination);
        noise.type = 'sawtooth';
        noise.frequency.setValueAtTime(80, t);
        noise.frequency.exponentialRampToValueAtTime(20, t + 0.8);
        noiseGain.gain.setValueAtTime(0.8, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
        noise.start(t); noise.stop(t + 0.8);

        // High crack
        for (let i = 0; i < 3; i++) {
            const click = ctx.createOscillator();
            const clickGain = ctx.createGain();
            click.connect(clickGain); clickGain.connect(ctx.destination);
            click.type = 'square';
            click.frequency.setValueAtTime(1200 - i * 200, t + i * 0.05);
            clickGain.gain.setValueAtTime(0.3, t + i * 0.05);
            clickGain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.1);
            click.start(t + i * 0.05); click.stop(t + i * 0.05 + 0.1);
        }
    }

    /** Reverse: Whoosh flip */
    _playReverse(ctx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(800, ctx.currentTime + 0.2);
        osc.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.4);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
        osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.4);
    }

    /** Skip: Quick glitch burst */
    _playSkip(ctx) {
        const t = ctx.currentTime;
        for (let i = 0; i < 4; i++) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain); gain.connect(ctx.destination);
            osc.type = 'square';
            osc.frequency.value = 600 + i * 150;
            gain.gain.setValueAtTime(0.2, t + i * 0.04);
            gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.04 + 0.04);
            osc.start(t + i * 0.04); osc.stop(t + i * 0.04 + 0.04);
        }
    }

    /** Wild: Magical shimmer */
    _playWild(ctx) {
        const t = ctx.currentTime;
        const freqs = [523, 659, 784, 1047];
        freqs.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain); gain.connect(ctx.destination);
            osc.type = 'sine';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0, t + i * 0.07);
            gain.gain.linearRampToValueAtTime(0.2, t + i * 0.07 + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.3);
            osc.start(t + i * 0.07); osc.stop(t + i * 0.07 + 0.3);
        });
    }

    /** Generic card play click */
    _playCard(ctx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = 'triangle';
        osc.frequency.value = 300;
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
        osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.1);
    }

    /** Draw single card (soft click) */
    _playDrawSingle(ctx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.value = 180;
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
        osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.1);
    }

    /** UNO shout – ascending two notes */
    _playUno(ctx) {
        const t = ctx.currentTime;
        [330, 660].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain); gain.connect(ctx.destination);
            osc.type = 'square';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.4, t + i * 0.12);
            gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.15);
            osc.start(t + i * 0.12); osc.stop(t + i * 0.12 + 0.15);
        });
    }

    /** Win: Victory fanfare */
    _playWin(ctx) {
        const t = ctx.currentTime;
        const melody = [523, 659, 784, 1047, 784, 1047, 1175];
        melody.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain); gain.connect(ctx.destination);
            osc.type = 'square';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.3, t + i * 0.12);
            gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.15);
            osc.start(t + i * 0.12); osc.stop(t + i * 0.12 + 0.18);
        });
    }

    /** Error buzz */
    _playError(ctx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.value = 80;
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.25);
    }

    /** Utility: Create a distortion curve for WaveShaper. */
    _makeDistortionCurve(amount) {
        const n = 256;
        const curve = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const x = (i * 2) / n - 1;
            curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
        }
        return curve;
    }
}

const audio = new AudioController();
export default audio;
