(function () {
  const palettes = {
    space: ['#030711', '#20205f', '#8a4fff', '#e8dcff'],
    ocean: ['#04233b', '#087f8c', '#65d6ce', '#e5fff9'],
    forest: ['#0a1d13', '#24523a', '#77a95f', '#e2efb3'],
    sunset: ['#27113f', '#b53b57', '#ff8c42', '#ffe3a3'],
    city: ['#090b18', '#26366b', '#ff4f9a', '#70f8ff'],
    fire: ['#170704', '#8f1d14', '#ff6b1a', '#ffe66d'],
    dream: ['#17112b', '#55407d', '#8bd3dd', '#f7e8ff'],
  };

  function hash(text) {
    let value = 2166136261;
    for (const char of text) {
      value ^= char.charCodeAt(0);
      value = Math.imul(value, 16777619);
    }
    return value >>> 0;
  }

  function sceneFor(prompt) {
    const text = prompt.toLowerCase();
    if (/space|galaxy|star|planet|rocket|alien/.test(text)) return 'space';
    if (/ocean|sea|water|wave|fish|beach/.test(text)) return 'ocean';
    if (/forest|tree|jungle|nature|garden/.test(text)) return 'forest';
    if (/sunset|sunrise|desert|sun/.test(text)) return 'sunset';
    if (/city|street|car|building|neon/.test(text)) return 'city';
    if (/fire|lava|flame|dragon/.test(text)) return 'fire';
    return 'dream';
  }

  function dimensions(ratio) {
    if (ratio === 'square') return [512, 512];
    if (ratio === 'portrait') return [360, 640];
    return [640, 360];
  }

  function mimeChoice() {
    const options = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    return options.find(type => MediaRecorder.isTypeSupported(type)) || '';
  }

  function drawFrame(ctx, width, height, prompt, scene, palette, particles, progress) {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, palette[0]);
    gradient.addColorStop(.55, palette[1]);
    gradient.addColorStop(1, palette[2]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const time = progress * Math.PI * 2;
    for (const particle of particles) {
      const x = (particle.x * width + Math.sin(time * particle.speed + particle.phase) * width * .12 + width) % width;
      const y = (particle.y * height - progress * height * particle.rise + height) % height;
      const radius = particle.size * Math.min(width, height);
      ctx.globalAlpha = particle.alpha;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (scene === 'ocean') {
      ctx.strokeStyle = palette[3];
      ctx.lineWidth = Math.max(3, height * .012);
      for (let row = 0; row < 4; row++) {
        ctx.beginPath();
        for (let x = -20; x <= width + 20; x += 12) {
          const y = height * (.55 + row * .1) + Math.sin(x * .025 + time * (1 + row * .15)) * height * .035;
          if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (scene === 'city') {
      ctx.fillStyle = '#090b12';
      for (let i = 0; i < 12; i++) {
        const buildingWidth = width / 12 + 2;
        const buildingHeight = height * (.18 + ((i * 37) % 25) / 100);
        ctx.fillRect(i * width / 12, height - buildingHeight, buildingWidth, buildingHeight);
      }
    } else if (scene === 'forest') {
      ctx.fillStyle = '#07120c';
      for (let i = 0; i < 14; i++) {
        const x = i * width / 13;
        const h = height * (.18 + ((i * 29) % 18) / 100);
        ctx.beginPath();
        ctx.moveTo(x, height - h);
        ctx.lineTo(x - width * .035, height);
        ctx.lineTo(x + width * .035, height);
        ctx.fill();
      }
    } else if (scene === 'sunset' || scene === 'fire') {
      ctx.fillStyle = palette[3];
      ctx.beginPath();
      ctx.arc(width * (.2 + progress * .6), height * .56, Math.min(width, height) * .13, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = palette[3];
      ctx.lineWidth = Math.max(2, width * .006);
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const angle = i * .18 + time;
        const radius = i * Math.min(width, height) * .0025;
        const x = width / 2 + Math.cos(angle) * radius;
        const y = height / 2 + Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    const safePrompt = prompt.trim().slice(0, 90);
    ctx.fillStyle = 'rgba(0,0,0,.42)';
    ctx.fillRect(0, height * .78, width, height * .22);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(18, Math.round(width * .035))}px system-ui, sans-serif`;
    const words = safePrompt.split(/\s+/);
    const lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > width * .82 && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    if (line) lines.push(line);
    lines.slice(0, 2).forEach((text, index) => {
      ctx.fillText(text, width / 2, height * .84 + index * height * .075);
    });
  }

  async function generate({ canvas, prompt, duration = 6, ratio = 'landscape', onProgress = () => {} }) {
    if (!window.MediaRecorder || !canvas.captureStream) throw new Error('This browser cannot record video. Try Chrome.');
    const [width, height] = dimensions(ratio);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const scene = sceneFor(prompt);
    const palette = palettes[scene];
    const seed = hash(prompt);
    const particles = Array.from({ length: 52 }, (_, index) => ({
      x: ((seed + index * 73) % 997) / 997,
      y: ((seed + index * 193) % 991) / 991,
      size: .003 + ((seed + index * 17) % 10) / 1800,
      speed: .4 + ((seed + index * 31) % 20) / 20,
      phase: ((seed + index * 11) % 628) / 100,
      rise: .2 + ((seed + index * 43) % 80) / 80,
      alpha: .35 + ((seed + index * 23) % 60) / 100,
      color: palette[2 + (index % 2)],
    }));

    const stream = canvas.captureStream(30);
    const mimeType = mimeChoice();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 4_000_000 } : undefined);
    const chunks = [];
    recorder.addEventListener('dataavailable', event => {
      if (event.data.size) chunks.push(event.data);
    });
    const stopped = new Promise(resolve => recorder.addEventListener('stop', resolve, { once: true }));
    recorder.start(200);

    const started = performance.now();
    await new Promise(resolve => {
      function frame(now) {
        const elapsed = (now - started) / 1000;
        const progress = Math.min(1, elapsed / duration);
        drawFrame(ctx, width, height, prompt, scene, palette, particles, progress);
        onProgress(progress);
        if (progress < 1) requestAnimationFrame(frame); else resolve();
      }
      requestAnimationFrame(frame);
    });

    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    const type = recorder.mimeType || mimeType || 'video/webm';
    return { blob: new Blob(chunks, { type }), type, scene, width, height };
  }

  window.FreeVideoGenerator = { generate, sceneFor };
})();
