(function () {
  const TAU = Math.PI * 2;
  const has = (text, words) => words.some(word => text.includes(word));

  function dimensions(ratio) {
    if (ratio === 'square') return [512, 512];
    if (ratio === 'portrait') return [360, 640];
    return [640, 360];
  }

  function analyzePrompt(prompt) {
    const text = prompt.toLowerCase();
    let subject = 'character';
    if (has(text, ['basketball', 'basket ball'])) subject = 'basketball';
    else if (has(text, ['cat', 'kitten'])) subject = 'cat';
    else if (has(text, ['dog', 'puppy'])) subject = 'dog';
    else if (has(text, ['rocket', 'spaceship', 'space ship'])) subject = 'rocket';
    else if (has(text, ['car', 'truck', 'vehicle'])) subject = 'car';
    else if (has(text, ['fish', 'shark', 'whale'])) subject = 'fish';
    else if (has(text, ['person', 'boy', 'girl', 'man', 'woman', 'kid', 'child'])) subject = 'person';

    let action = 'move';
    if (has(text, ['walking', 'walks', 'walk '])) action = 'walk';
    else if (has(text, ['running', 'runs', 'run '])) action = 'run';
    else if (has(text, ['jumping', 'jumps', 'jump '])) action = 'jump';
    else if (has(text, ['flying', 'flies', 'fly '])) action = 'fly';
    else if (has(text, ['swimming', 'swims', 'swim '])) action = 'swim';
    else if (has(text, ['dancing', 'dances', 'dance '])) action = 'dance';
    else if (has(text, ['bouncing', 'bounces', 'bounce '])) action = 'bounce';

    let setting = 'park';
    if (has(text, ['sidewalk', 'street', 'road', 'city'])) setting = 'sidewalk';
    else if (has(text, ['space', 'galaxy', 'planet', 'stars'])) setting = 'space';
    else if (has(text, ['ocean', 'sea', 'underwater', 'water'])) setting = 'ocean';
    else if (has(text, ['beach', 'sand'])) setting = 'beach';
    else if (has(text, ['forest', 'woods', 'jungle'])) setting = 'forest';
    else if (has(text, ['desert'])) setting = 'desert';
    const colors = {
      blue: '#2878d0',
      red: '#df3d45',
      green: '#36a269',
      yellow: '#f4c542',
      orange: '#f47b20',
      purple: '#8a5bd1',
      pink: '#ef6f9e',
      black: '#24262b',
      white: '#f4f5f7',
    };
    const colorName = Object.keys(colors).find(name => new RegExp(`\\b${name}\\b`).test(text)) || 'red';
    return { subject, action, setting, colorName, color: colors[colorName] };
  }

  function roundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  }

  function drawBackground(ctx, width, height, setting, progress) {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    if (setting === 'space') {
      sky.addColorStop(0, '#07102f'); sky.addColorStop(1, '#2b155a');
    } else if (setting === 'ocean') {
      sky.addColorStop(0, '#0585b8'); sky.addColorStop(1, '#04395d');
    } else {
      sky.addColorStop(0, '#5bc8ff'); sky.addColorStop(1, '#dff7ff');
    }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);

    if (setting === 'space') {
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 50; i++) {
        ctx.globalAlpha = .35 + (i % 5) * .12;
        ctx.beginPath();
        ctx.arc((i * 83 + progress * 80) % width, (i * 47) % (height * .76), 1 + i % 3, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#8a6cdf'; ctx.beginPath(); ctx.arc(width * .78, height * .24, height * .12, 0, TAU); ctx.fill();
      return height * .8;
    }
    if (setting === 'ocean') {
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      for (let i = 0; i < 18; i++) {
        ctx.beginPath();
        ctx.arc((i * 79 + progress * 120) % width, height - ((i * 43 + progress * height) % height), 2 + i % 4, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#d8bc72'; ctx.fillRect(0, height * .82, width, height * .18);
      return height * .78;
    }

    ctx.fillStyle = setting === 'desert' || setting === 'beach' ? '#e9c46a' : '#69b84a';
    ctx.fillRect(0, height * .64, width, height * .36);
    if (setting === 'forest') {
      for (let i = 0; i < 9; i++) {
        const x = i * width / 8;
        ctx.fillStyle = '#5a3a22'; ctx.fillRect(x - 5, height * .3, 10, height * .38);
        ctx.fillStyle = i % 2 ? '#237a3b' : '#17652f';
        ctx.beginPath(); ctx.arc(x, height * .3, height * .16, 0, TAU); ctx.fill();
      }
    } else if (setting === 'sidewalk') {
      ctx.fillStyle = '#48535b'; ctx.fillRect(0, height * .63, width, height * .16);
      ctx.strokeStyle = '#f5d76e'; ctx.lineWidth = height * .012; ctx.setLineDash([width * .09, width * .055]);
      ctx.beginPath(); ctx.moveTo(0, height * .71); ctx.lineTo(width, height * .71); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#d2d5d4'; ctx.fillRect(0, height * .79, width, height * .21);
      ctx.strokeStyle = '#a8adac'; ctx.lineWidth = 2;
      for (let x = -width * .1; x < width * 1.1; x += width * .18) {
        const shifted = (x - progress * width * .18 + width * 1.2) % (width * 1.2) - width * .1;
        ctx.beginPath(); ctx.moveTo(shifted, height * .79); ctx.lineTo(shifted - width * .06, height); ctx.stroke();
      }
      for (let i = 0; i < 7; i++) {
        const bx = i * width / 6;
        ctx.fillStyle = ['#ed6a5a', '#4d7ea8', '#f2cc8f'][i % 3];
        ctx.fillRect(bx, height * (.3 + (i % 2) * .05), width / 7, height * .33);
        ctx.fillStyle = '#dff4ff'; ctx.fillRect(bx + width * .025, height * .38, width * .04, height * .06);
      }
      return height * .8;
    }
    return height * .82;
  }

  function drawLeg(ctx, x, y, scale, phase, color) {
    const swing = Math.sin(phase) * scale * .2;
    ctx.strokeStyle = color; ctx.lineWidth = scale * .1; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + swing, y + scale * .36); ctx.lineTo(x - swing * .25, y + scale * .68); ctx.stroke();
    ctx.fillStyle = '#fff';
    roundedRect(ctx, x - swing * .25 - scale * .11, y + scale * .61, scale * .28, scale * .13, scale * .06); ctx.fill();
  }

  function drawBasketball(ctx, x, y, size, phase, action) {
    const bodyY = y - size * .88;
    if (['walk', 'run', 'dance'].includes(action)) {
      drawLeg(ctx, x - size * .2, bodyY + size * .33, size, phase, '#252525');
      drawLeg(ctx, x + size * .2, bodyY + size * .33, size, phase + Math.PI, '#252525');
    }
    ctx.save(); ctx.translate(x, bodyY); ctx.rotate(phase * .08);
    ctx.fillStyle = '#f47b20'; ctx.strokeStyle = '#242424'; ctx.lineWidth = Math.max(3, size * .045);
    ctx.beginPath(); ctx.arc(0, 0, size * .52, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, size * .52, -.72, .72); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, size * .52, Math.PI - .72, Math.PI + .72); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-size * .52, 0); ctx.lineTo(size * .52, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -size * .55, size * .7, .72, Math.PI - .72); ctx.stroke();
    ctx.fillStyle = '#1f1f1f';
    ctx.beginPath(); ctx.arc(-size * .17, -size * .12, size * .04, 0, TAU); ctx.arc(size * .17, -size * .12, size * .04, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#1f1f1f'; ctx.lineWidth = size * .025;
    ctx.beginPath(); ctx.arc(0, size * .02, size * .16, .15, Math.PI - .15); ctx.stroke();
    ctx.restore();
  }

  function drawPerson(ctx, x, y, size, phase) {
    drawLeg(ctx, x - size * .1, y - size * .5, size, phase, '#274c77');
    drawLeg(ctx, x + size * .1, y - size * .5, size, phase + Math.PI, '#274c77');
    ctx.fillStyle = '#f4a261'; ctx.beginPath(); ctx.arc(x, y - size * 1.25, size * .25, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e63946'; roundedRect(ctx, x - size * .3, y - size, size * .6, size * .58, size * .15); ctx.fill();
  }

  function drawCar(ctx, x, y, size, color) {
    ctx.fillStyle = color; roundedRect(ctx, x - size * .65, y - size * .55, size * 1.3, size * .46, size * .15); ctx.fill();
    ctx.fillStyle = '#bde0fe'; roundedRect(ctx, x - size * .35, y - size * .8, size * .7, size * .35, size * .1); ctx.fill();
    ctx.fillStyle = '#222';
    for (const dx of [-.4, .4]) { ctx.beginPath(); ctx.arc(x + dx * size, y - size * .08, size * .15, 0, TAU); ctx.fill(); }
  }

  function drawRocket(ctx, x, y, size, phase) {
    ctx.save(); ctx.translate(x, y - size * .55); ctx.rotate(-.35);
    ctx.fillStyle = '#f1f5f9'; ctx.beginPath(); ctx.moveTo(size * .65, 0); ctx.lineTo(-size * .35, -size * .32); ctx.lineTo(-size * .35, size * .32); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#54c5eb'; ctx.beginPath(); ctx.arc(size * .12, 0, size * .15, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.moveTo(-size * .32, -size * .18); ctx.lineTo(-size * (.75 + .15 * Math.sin(phase)), 0); ctx.lineTo(-size * .32, size * .18); ctx.fill(); ctx.restore();
  }

  function drawAnimal(ctx, x, y, size, subject, phase) {
    const color = subject === 'cat' ? '#f4a261' : '#9c6644';
    ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y - size * .55, size * .52, size * .3, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x + size * .45, y - size * .78, size * .25, 0, TAU); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = size * .09; ctx.beginPath(); ctx.moveTo(x - size * .45, y - size * .65); ctx.quadraticCurveTo(x - size * .8, y - size * (1 + .1 * Math.sin(phase)), x - size * .65, y - size * 1.1); ctx.stroke();
    drawLeg(ctx, x - size * .27, y - size * .45, size * .55, phase, color);
    drawLeg(ctx, x + size * .2, y - size * .45, size * .55, phase + Math.PI, color);
  }

  function drawFish(ctx, x, y, size, phase) {
    ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.ellipse(x, y - size * .55, size * .55, size * .3, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - size * .5, y - size * .55); ctx.lineTo(x - size * .85, y - size * (.85 + .08 * Math.sin(phase))); ctx.lineTo(x - size * .85, y - size * (.25 - .08 * Math.sin(phase))); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x + size * .25, y - size * .62, size * .04, 0, TAU); ctx.fill();
  }

  function fitCaption(ctx, text, maxWidth, maxLines) {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    let omitted = false;
    for (let index = 0; index < words.length; index++) {
      const candidate = line ? `${line} ${words[index]}` : words[index];
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else if (lines.length < maxLines - 1) {
        lines.push(line || words[index]);
        line = line ? words[index] : '';
      } else {
        omitted = true;
        break;
      }
    }
    if (line && lines.length < maxLines) lines.push(line);
    if (omitted && lines.length) {
      let last = lines.length === maxLines ? lines.pop() : (line || lines.pop());
      while (last && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.replace(/\s+\S+$/, '');
      }
      lines.push(`${last || '…'}${last ? '…' : ''}`);
    }
    return lines;
  }

  function drawCaption(ctx, width, height, caption) {
    const text = caption.trim();
    if (!text) return;
    const fontSize = Math.max(15, Math.round(width * .03));
    ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
    const lines = fitCaption(ctx, text, width * .84, 2);
    const boxHeight = Math.max(height * .12, fontSize * (lines.length + 1));
    ctx.fillStyle = 'rgba(7,15,25,.76)';
    roundedRect(ctx, width * .04, height * .04, width * .92, boxHeight, height * .035); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((line, index) => {
      ctx.fillText(line, width / 2, height * .04 + boxHeight * (index + 1) / (lines.length + 1));
    });
  }

  function drawFrame(ctx, width, height, caption, plan, progress) {
    const floor = drawBackground(ctx, width, height, plan.setting, progress);
    const phase = progress * TAU * (plan.action === 'run' ? 7 : 4);
    let x = -width * .13 + progress * width * 1.25;
    let y = floor;
    if (plan.action === 'jump' || plan.action === 'bounce') y -= Math.abs(Math.sin(phase)) * height * .18;
    if (plan.action === 'fly') y = height * (.55 - .16 * Math.sin(phase * .5));
    if (plan.action === 'dance') { x = width * .5 + Math.sin(phase) * width * .08; y -= Math.abs(Math.sin(phase * 2)) * height * .05; }
    const size = Math.min(width, height) * .2;

    ctx.fillStyle = 'rgba(20,30,35,.2)'; ctx.beginPath(); ctx.ellipse(x, floor + size * .03, size * .55, size * .12, 0, 0, TAU); ctx.fill();
    if (plan.subject === 'basketball') drawBasketball(ctx, x, y, size, phase, plan.action);
    else if (plan.subject === 'person' || plan.subject === 'character') drawPerson(ctx, x, y, size, phase);
    else if (plan.subject === 'car') drawCar(ctx, x, y, size, plan.color);
    else if (plan.subject === 'rocket') drawRocket(ctx, x, y, size, phase);
    else if (plan.subject === 'fish') drawFish(ctx, x, y, size, phase);
    else drawAnimal(ctx, x, y, size, plan.subject, phase);

    drawCaption(ctx, width, height, caption);
  }

  function mimeChoice() {
    return ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      .find(type => MediaRecorder.isTypeSupported(type)) || '';
  }

  async function generate({ canvas, prompt, caption = prompt, duration = 6, ratio = 'landscape', onProgress = () => {} }) {
    if (!window.MediaRecorder || !canvas.captureStream) throw new Error('This browser cannot record video. Try Chrome.');
    const [width, height] = dimensions(ratio); canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d'); const plan = analyzePrompt(prompt);
    const stream = canvas.captureStream(30); const mimeType = mimeChoice();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 4_000_000 } : undefined);
    const chunks = []; recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
    const stopped = new Promise(resolve => recorder.addEventListener('stop', resolve, { once: true })); recorder.start(200);
    const started = performance.now();
    await new Promise(resolve => {
      function frame(now) {
        const progress = Math.min(1, (now - started) / 1000 / duration);
        drawFrame(ctx, width, height, caption, plan, progress); onProgress(progress);
        if (progress < 1) requestAnimationFrame(frame); else resolve();
      }
      requestAnimationFrame(frame);
    });
    recorder.stop(); await stopped; stream.getTracks().forEach(track => track.stop());
    const type = recorder.mimeType || mimeType || 'video/webm';
    return { blob: new Blob(chunks, { type }), type, plan, width, height };
  }

  function preview(canvas, prompt, ratio = 'landscape', progress = .5, caption = prompt) {
    const [width, height] = dimensions(ratio); canvas.width = width; canvas.height = height;
    const plan = analyzePrompt(prompt); drawFrame(canvas.getContext('2d'), width, height, caption, plan, progress);
    return plan;
  }

  window.FreeVideoGenerator = { generate, preview, analyzePrompt, fitCaption };
})();
