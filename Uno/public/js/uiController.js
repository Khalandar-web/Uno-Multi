/**
 * uiController.js  (v2)
 * Handles DOM manipulation, premium card rendering,
 * GSAP animations, 3D tilt, timer ring, UNO overlay, confetti.
 */

import audio from './audioController.js';

const TURN_DURATION = 30;

// ─── Card metadata ────────────────────────────────────────────

const CARD_ICONS = {
    'skip': '⊘',
    'reverse': '↺',
    '+2': '+2',
    '+4': '+4',
    '+6': '+6',
    '+10': '+10',
    'wild': '★',
};

function getLabel(card) { return CARD_ICONS[card.value] ?? card.value; }

function getValueSize(v) {
    if (['+10', 'wild', '★'].includes(v)) return 'md';
    if (['+2', '+4', '+6', 'skip', 'reverse', '⊘', '↺'].includes(v)) return 'lg';
    return 'xl';
}

function getColorClass(card) {
    if (card.value === '+10') return 'wild no-mercy';
    if (card.type === 'wild' && card.chosenColor) return card.chosenColor;
    if (card.color === 'wild') return 'wild';
    return card.color;
}

// ─── Card creation ────────────────────────────────────────────

/**
 * Creates a premium DOM card element.
 * @param {Object}  card
 * @param {boolean} playable
 * @returns {HTMLElement}
 */
export function createCardElement(card, playable = false) {
    const el = document.createElement('div');
    const colorClass = getColorClass(card);
    el.className = `card ${colorClass} ${playable ? 'playable' : 'not-playable'}`;
    el.dataset.cardId = card.id;

    const label = getLabel(card);
    const sizeClass = getValueSize(label);

    const isWild4or10 = card.value === '+4' || card.value === '+10';
    const isWildStar = card.value === 'wild';

    let innerHTML;
    if (isWild4or10) {
        innerHTML = `
      <div class="card-body">
        <div class="card-oval">
          <div class="card-wild-wheel"></div>
          <span class="card-plus-text">${label}</span>
        </div>
        <div class="card-shine"></div>
      </div>
      <span class="card-corner tl">${label}</span>
      <span class="card-corner br">${label}</span>
    `;
    } else if (isWildStar) {
        innerHTML = `
      <div class="card-body">
        <div class="card-oval">
          <div class="card-wild-wheel"></div>
        </div>
        <div class="card-shine"></div>
      </div>
      <span class="card-corner tl">★</span>
      <span class="card-corner br">★</span>
    `;
    } else {
        innerHTML = `
      <div class="card-body">
        <div class="card-oval">
          <span class="card-value ${sizeClass}">${label}</span>
        </div>
        <div class="card-shine"></div>
      </div>
      <span class="card-corner tl">${label}</span>
      <span class="card-corner br">${label}</span>
    `;
    }

    el.innerHTML = innerHTML;

    // 3D tilt on mousemove
    if (playable) {
        el.addEventListener('mousemove', e => tiltCard(e, el));
        el.addEventListener('mouseleave', () => resetTilt(el));
    }

    return el;
}

// ─── 3D tilt ──────────────────────────────────────────────────

function tiltCard(e, el) {
    const r = el.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    el.style.transform = `perspective(700px) rotateX(${-dy * 16}deg) rotateY(${dx * 16}deg) translateY(-22px) scale(1.07)`;
    const shine = el.querySelector('.card-shine');
    if (shine) shine.style.background = `radial-gradient(circle at ${(dx + 1) / 2 * 100}% ${(dy + 1) / 2 * 100}%, rgba(255,255,255,.28) 0%, transparent 65%)`;
}
function resetTilt(el) {
    el.style.transform = '';
    const shine = el.querySelector('.card-shine');
    if (shine) shine.style.background = '';
}

// ─── Screen manager ───────────────────────────────────────────

export function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const t = document.getElementById(id);
    if (!t) return;
    t.classList.add('active');
    gsap.fromTo(t, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'power2.out' });
}

// ─── HUD ──────────────────────────────────────────────────────

export function updateHUD(state, myId) {
    const myName = state.players[myId]?.name ?? 'You';
    document.getElementById('my-name-label').textContent = myName;
    document.getElementById('hud-room-id').textContent = `Room: ${window.__roomId || ''}`;

    const el = document.getElementById('current-player-name');
    if (state.currentPlayerId === myId) {
        el.textContent = 'Your Turn!';
        el.style.color = 'var(--neon-green)';
    } else {
        el.textContent = state.players[state.currentPlayerId]?.name ?? '---';
        el.style.color = 'var(--neon-yellow)';
    }

    document.getElementById('direction-indicator').textContent = state.direction === 1 ? '▶' : '◀';

    const dot = document.getElementById('current-color-dot');
    dot.className = `color-dot ${state.currentColor}`;

    const pending = document.getElementById('pending-draw-badge');
    if (state.pendingDraw > 0) {
        document.getElementById('pending-draw-count').textContent = state.pendingDraw;
        pending.classList.remove('hidden');
    } else {
        pending.classList.add('hidden');
    }

    document.getElementById('draw-pile-count').textContent = state.drawPileCount;

    // UNO button glow
    const btnUno = document.getElementById('btn-uno');
    state.players[myId]?.unoCallRequired ? btnUno.classList.add('pulsing') : btnUno.classList.remove('pulsing');
}

// ─── Timer bar ────────────────────────────────────────────────

export function updateTimerBar(timeLeft) {
    const pct = Math.max(0, (timeLeft / TURN_DURATION) * 100);
    const fill = document.getElementById('timer-bar-fill');
    const text = document.getElementById('timer-text');
    if (!fill || !text) return;

    fill.style.width = `${pct}%`;
    text.textContent = Math.round(timeLeft);

    const urgent = timeLeft <= 10;
    fill.className = `timer-bar-fill${urgent ? ' urgent' : ''}`;
    text.className = `timer-text${urgent ? ' urgent' : ''}`;
}

// ─── Discard pile ─────────────────────────────────────────────

export function renderDiscardPile(state) {
    const pile = document.getElementById('discard-pile');
    pile.innerHTML = '';

    if (state.discardTop) {
        const c = createCardElement(state.discardTop, false);
        c.style.cursor = 'default';
        pile.appendChild(c);
    }

    // Stack-window indicator
    if (state.stackWindowOpen && state.pendingDraw > 0) {
        const ring = document.createElement('div');
        ring.className = 'stack-window-ring';
        pile.appendChild(ring);
    }
}

// ─── My hand ──────────────────────────────────────────────────

export function renderMyHand(hand, state, myId, onPlay) {
    const handEl = document.getElementById('my-hand');
    const isMyTurn = state.currentPlayerId === myId;

    const existingIds = new Set([...handEl.querySelectorAll('.card')].map(c => c.dataset.cardId));
    handEl.innerHTML = '';

    hand.forEach((card, i) => {
        const playable = isMyTurn && isClientPlayable(card, state);
        const el = createCardElement(card, playable);

        if (playable) {
            el.addEventListener('click', () => { audio.play('card'); onPlay(card, el); });
        }

        if (!existingIds.has(card.id)) {
            // Animate card dealing from the draw pile position
            const drawPile = document.getElementById('draw-pile');
            let startX = 0, startY = 200;
            if (drawPile) {
                const dR = drawPile.getBoundingClientRect();
                const hR = handEl.getBoundingClientRect();
                // We estimate the slot position by spreading them out
                startX = dR.left - (hR.left + hand.length * 45) + (i * 90);
                startY = dR.top - hR.top;
            }

            gsap.fromTo(el,
                { x: startX, y: startY, opacity: 0, rotateX: 180, rotateY: Math.random() * 45 - 22, rotateZ: Math.random() * 30 - 15, scale: 0.5 },
                { x: 0, y: 0, opacity: 1, rotateX: 0, rotateY: 0, rotateZ: 0, scale: 1, duration: 0.6, delay: i * 0.06, ease: 'back.out(1.2)' }
            );
        }
        handEl.appendChild(el);
    });
}

function isClientPlayable(card, state) {
    const { pendingDraw, currentColor, discardTop } = state;
    if (pendingDraw > 0) {
        if (!card.stackable) return false;
        const types = ['+2', '+6', '+4'];
        return types.includes(card.value) && card.value === discardTop.value;
    }
    if (card.type === 'wild') return true;
    if (card.color === currentColor) return true;
    if (card.value === discardTop?.value) return true;
    return false;
}

// ─── Opponents ────────────────────────────────────────────────

export function renderOpponents(state, myId, onUnoAccuse) {
    const area = document.getElementById('opponents-area');
    area.innerHTML = '';

    for (const pid of state.playerOrder) {
        if (pid === myId) continue;
        const player = state.players[pid];
        if (!player) continue;

        const isActive = state.currentPlayerId === pid;
        const timeLeft = state.turnTimeLeft ?? TURN_DURATION;
        const pct = isActive ? Math.max(0, (timeLeft / TURN_DURATION)) : 1;
        const circ = 88; // 2π × 14
        const dashOffset = circ * (1 - pct);
        const ringStroke = timeLeft <= 10 ? '#ff3b30' : '#007aff';

        const miniCards = Math.min(player.cardCount, 7);
        const miniHTML = Array.from({ length: miniCards }, () => '<div class="mini-card"></div>').join('');

        const slot = document.createElement('div');
        slot.className = `opponent-slot${isActive ? ' active-player' : ''}${!player.connected ? ' disconnected' : ''}`;
        slot.innerHTML = `
      ${player.unoCallRequired ? '<span class="uno-badge">UNO!</span>' : ''}
      ${isActive ? `
        <div class="opponent-timer-ring" aria-label="Turn timer">
          <svg viewBox="0 0 34 34">
            <circle class="ring-track" cx="17" cy="17" r="14"/>
            <circle class="ring-fill${timeLeft <= 10 ? ' urgent' : ''}" cx="17" cy="17" r="14"
              stroke="${ringStroke}"
              stroke-dasharray="${circ}"
              stroke-dashoffset="${dashOffset.toFixed(1)}"/>
          </svg>
        </div>` : ''}
      <span class="opponent-name">${player.name}</span>
      <span class="opponent-card-count">${player.cardCount}</span>
      <div class="opponent-mini-hand">${miniHTML}</div>
    `;

        if (player.unoCallRequired) {
            slot.style.cursor = 'pointer';
            slot.title = `Catch ${player.name}'s UNO!`;
            slot.addEventListener('click', () => onUnoAccuse(pid));
        }

        area.appendChild(slot);
    }
}

// ─── Toast ────────────────────────────────────────────────────

export function showToast(msg, type = 'info', duration = 3000) {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => {
        t.style.animation = 'toastOut .3s ease both';
        setTimeout(() => t.remove(), 320);
    }, duration);
}

// ─── Lobby ────────────────────────────────────────────────────

export function updateLobby(data, myId) {
    document.getElementById('display-room-id').textContent = data.roomId;
    const list = document.getElementById('player-list');
    const count = document.getElementById('player-count');
    list.innerHTML = '';
    count.textContent = `(${data.players.length}/8)`;

    for (const p of data.players) {
        const li = document.createElement('li');
        li.textContent = p.name;
        if (p.id === data.hostId) li.innerHTML += ' <span class="player-badge">HOST</span>';
        if (p.id === myId) li.style.color = 'var(--neon-cyan)';
        list.appendChild(li);
    }

    const hostCtrl = document.getElementById('host-controls');
    const guestWait = document.getElementById('guest-waiting');
    const btnStart = document.getElementById('btn-start');

    if (data.hostId === myId) {
        hostCtrl.classList.remove('hidden');
        guestWait.style.display = 'none';
        const ok = data.players.length >= 2;
        btnStart.disabled = !ok;
        btnStart.style.opacity = ok ? '1' : '0.5';
    } else {
        hostCtrl.classList.add('hidden');
        guestWait.style.display = 'flex';
    }
}

// ─── UNO Announcement ────────────────────────────────────────

export function showUnoAnnounce(playerName) {
    const overlay = document.getElementById('overlay-uno-announce');
    document.getElementById('uno-announce-player').textContent = `— ${playerName} —`;
    overlay.classList.remove('hidden');
    overlay.classList.add('show');
    // Reset & re-trigger animation
    void overlay.offsetWidth;
    overlay.classList.remove('show');
    void overlay.offsetWidth;
    overlay.classList.add('show');

    setTimeout(() => {
        overlay.classList.remove('show');
        overlay.classList.add('hidden');
    }, 2400);
}

// ─── Explosion particles ──────────────────────────────────────

export function triggerExplosion(color, count = 30) {
    for (let i = 0; i < count; i++) {
        const p = document.createElement('div');
        p.className = 'particle';
        const sz = Math.random() * 12 + 5;
        p.style.cssText = `width:${sz}px;height:${sz}px;background:${color};box-shadow:0 0 ${sz}px ${color};left:50vw;top:50vh;transform:translate(-50%,-50%)`;
        document.body.appendChild(p);
        const angle = (Math.random() * 360 * Math.PI) / 180;
        const vel = Math.random() * 380 + 100;
        gsap.to(p, {
            x: Math.cos(angle) * vel,
            y: Math.sin(angle) * vel,
            opacity: 0, scale: Math.random() * .5 + .2,
            duration: Math.random() * .8 + .4, ease: 'power2.out',
            onComplete: () => p.remove(),
        });
    }
}

export function flashScreen(color) {
    const f = document.createElement('div');
    f.style.cssText = `position:fixed;inset:0;background:${color};opacity:.35;z-index:4500;pointer-events:none`;
    document.body.appendChild(f);
    gsap.to(f, { opacity: 0, duration: .5, ease: 'power2.out', onComplete: () => f.remove() });
}

// ─── Confetti + win ──────────────────────────────────────────

export function showGameOver(winnerName, isMine) {
    const overlay = document.getElementById('overlay-game-over');
    const titleEl = overlay.querySelector('.game-over-title');
    overlay.querySelector('.game-over-icon').textContent = isMine ? '🏆' : '💀';
    titleEl.textContent = isMine ? 'VICTORY!' : 'GAME OVER';
    titleEl.style.color = isMine ? 'var(--neon-cyan)' : 'var(--card-red)';
    document.getElementById('game-over-winner').textContent = isMine ? 'You won! 🎉' : `${winnerName} wins!`;
    overlay.classList.remove('hidden');
    if (isMine) triggerConfetti();
}

function triggerConfetti() {
    const end = Date.now() + 4500;
    const colors = ['#007aff', '#af52de', '#ff3b30', '#ffcc00', '#34c759'];
    const frame = () => {
        confetti({ particleCount: 6, angle: 60, spread: 55, origin: { x: 0 }, colors });
        confetti({ particleCount: 6, angle: 120, spread: 55, origin: { x: 1 }, colors });
        if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
}

// ─── Draw animation ──────────────────────────────────────────

export function animateDrawCards(count) {
    const drawPile = document.getElementById('draw-pile');
    const handEl = document.getElementById('my-hand');
    if (!drawPile || !handEl) return;

    const dR = drawPile.getBoundingClientRect();
    const hR = handEl.getBoundingClientRect();

    for (let i = 0; i < Math.min(count, 12); i++) {
        const g = document.createElement('div');
        g.className = 'card-back';
        g.style.cssText = `
            position:fixed;
            left:${dR.left}px;
            top:${dR.top}px;
            z-index:3000;
            pointer-events:none;
            width: 90px;
            height: 134px;
            border-radius: 12px;
            background: #ffffff;
            border: 5px solid #000;
            box-shadow: 0 4px 10px rgba(0,0,0,0.2)
        `;
        document.body.appendChild(g);

        gsap.to(g, {
            left: hR.left + hR.width / 2 - 45,
            top: hR.top,
            rotateX: 360,
            rotateY: Math.random() * 180,
            rotateZ: Math.random() * 90 - 45,
            scale: 0.8,
            duration: 0.6,
            delay: i * 0.08,
            ease: 'power3.inOut',
            onComplete: () => g.remove(),
        });
    }
}

// ─── Discard animation ─────────────────────────────────────────

export function animatePlayCard(cardEl) {
    return new Promise(resolve => {
        const discardPile = document.getElementById('discard-pile');
        if (!discardPile || !cardEl) return resolve();

        const cR = cardEl.getBoundingClientRect();
        const dR = discardPile.getBoundingClientRect();

        // Clone the card to animate it independently of the flex layout
        const clone = cardEl.cloneNode(true);
        clone.style.cssText = `
            position: fixed;
            left: ${cR.left}px;
            top: ${cR.top}px;
            z-index: 4000;
            margin: 0;
            pointer-events: none;
        `;
        document.body.appendChild(clone);
        cardEl.style.visibility = 'hidden';

        gsap.to(clone, {
            left: dR.left,
            top: dR.top,
            rotateX: Math.random() * 10 - 5,
            rotateY: Math.random() * 10 - 5,
            rotateZ: Math.random() * 20 - 10,
            scale: 1,
            duration: 0.4,
            ease: 'power2.in',
            onComplete: () => {
                clone.remove();
                resolve();
            }
        });
    });
}

// ─── Color picker ─────────────────────────────────────────────

export function openColorPicker() {
    return new Promise(resolve => {
        const overlay = document.getElementById('overlay-color-picker');
        overlay.classList.remove('hidden');
        const cleanup = () => overlay.classList.add('hidden');
        overlay.querySelectorAll('.color-btn').forEach(btn => {
            btn.addEventListener('click', () => { cleanup(); resolve(btn.dataset.color); }, { once: true });
        });
    });
}
