import {counts} from "./rhythm.js";

const paths = {
  music:"M9 17V5l12-3v13M9 9l12-3M9 17a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0M21 15a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0",
  graph:"M4 20V11m8 9V4m8 16v-6",
  bars:"M4 20v-6m7 6V9m7 11V4",
  home:"m3 10 9-8 9 8v10q0 1-1 1h-5v-8H9v8H4q-1 0-1-1z",
  shuffle:"M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4-3m5-6q2-3 4-3h3m-3-3 3 3-3 3",
  help:"M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12.4 12 14m0 3h.01",
  sound:"M11 4 5.5 9H2v6h3.5l5.5 5zM15 8q4 4 0 8m3-11q7 7 0 14",
  minus:"M5 12h14",plus:"M5 12h14M12 5v14",right:"M4 12h16m-6-6 6 6-6 6",
  down:"m6 9 6 6 6-6", close:"m6 6 12 12M6 18 18 6",
  sliders:"M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0m7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0",
  metro:"M9 3h5l5 18H4zM6 16h11m-6 0L21 4m-5 4 2 2",
  keyboard:"M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8",
  mic:"M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-4 0h8",
  play:"M6 4q0-2 2-1l12 8q1.6 1 0 2L8 21q-2 1-2-1z",
  stop:"M5 5h14v14H5z"
};

export function drawIcon(node, key = node.dataset.icon) {
  node.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'
    + (key === "bars" || key === "graph" ? 3.3 : 2) + '" stroke-linecap="round" stroke-linejoin="round">'
    + (key === "flame" ? '<path fill="#ff6930" stroke="none" d="M13 0c1 6 9 8 8 16-1 6-5 8-9 8-6 0-10-4-9-10 .3-3 2-5 4-7 0 4 2 4 2 4-1-6 4-7 4-11"/><path stroke="none" fill="#ffcf64" d="M13 12c-1 4-5 4-5 8a4 4 0 0 0 8 0q0-4-3-8"/>'
      : '<path d="' + paths[key] + '" fill="' + (["play","stop"].includes(key) ? "currentColor" : "none") + '"/>')
    + '</svg>';
}

const svg = (w,h,inside) => `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inside}</svg>`;
function stroke(x, y, scale, mark, index) {
  return `<g class="note" data-index="${index}" transform="translate(${x} ${y})">
    <ellipse fill="currentColor" rx="${7*scale}" ry="${5*scale}" transform="rotate(-22)"/>
    <path stroke="currentColor" stroke-width="1.9" d="M${6*scale} 0V-36"/>
    <text text-anchor="middle" y="55" font-family="Arial,sans-serif" font-weight="bold" font-size="${14*scale+1}" fill="currentColor">${mark}</text>
  </g>`;
}
function beam(n, left, right, y, scale) {
  if (n === 1) return "";
  return `<path d="M${left+6*scale-1} ${y-34}H${right+6*scale+1}${n===4 ? "M"+(left+6*scale-1)+" "+(y-26)+"H"+(right+6*scale+1) : ""}" stroke="currentColor" stroke-width="5"/>
   ${n===3 ? '<text x="'+((left+right)/2+6*scale)+'" y="'+(y-42)+'" fill="currentColor" font-size="14" font-weight="bold" text-anchor="middle">3</text>' : ""}`;
}

export function lessonExamples(groups) {
  return [...new Set(groups)].sort().map(n => {
    const x = i => 54 + (i-(n-1)/2)*27;
    const notes = Array.from({length:n}, (_,i) => stroke(x(i),56,1,"",i)).join("");
    return '<div class="example">' + svg(115,72,notes+beam(n,x(0),x(n-1),56,1))
      + '<div><b>' + ["","Quarter note","Eighth notes","Triplet","Sixteenth notes"][n]
      + '</b><small>Count “' + counts[n] + '” in one beat.</small></div></div>';
  }).join("");
}

export function drawSheet(container, exercise) {
  const width = container.clientWidth || 1000;
  const dense = exercise.level >= 3;
  const bars = width < 305 && dense ? 1 : width < (dense ? 860 : 640) ? 2 : 4;
  const rows = 4 / bars;
  const w = Math.max(width, (dense ? 218 : 160)*bars+54);
  const h = 144, start = 69, step = (w - start - 17)/(4*bars);
  const scale = Math.min(1,step/(dense ? 54 : 37));
  const points = [];
  let content = "";
  for (let row = 0; row < rows; row++) {
    const y = row*h + 67;
    const end = w - 6;
    for (let line=0; line<5; line++) {
      content += `<path stroke="#838b82" stroke-width="1.1" d="M3 ${y-12+line*12}H${end}"/>`;
    }
    content += `<path stroke="currentColor" stroke-width="4.5" d="M17 ${y+1}v22M24 ${y+1}v22"/>
      <g text-anchor="middle" font-family="Georgia,serif" font-size="30" font-weight="900" fill="currentColor">
       <text x="47" y="${y+11}">4</text><text x="47" y="${y+35}">4</text>
      </g>`;
    for (let j=0; j<=bars; j++) {
      const x = j===0 ? 3 : j===bars ? end : start + j*step*4;
      content += `<path stroke="currentColor" stroke-width="1.6" d="M${x} ${y-12}v48"/>`;
    }
    if (row===rows-1) content += `<path stroke="currentColor" stroke-width="4.5" d="M${w-1} ${y-12}v48"/>`;
    for(let b=0; b<bars*4; b++) {
      const beat = row*bars*4+b;
      const n = exercise.groups[beat];
      const offset = step/(2*Math.max(n,2));
      const x = i => start + b*step + offset + i*step/n;
      for(let i=0; i<n; i++) {
        const index = points.length;
        points.push({x:x(i),y,beat:beat+i/n});
        content += stroke(x(i),y,scale,exercise.notes[index].hand,index);
      }
      content += beam(n,x(0),x(n-1),y,scale);
    }
  }
  const cursor = '<rect class="cursor" x="0" y="0" width="22" height="112" rx="7" fill="#ffdbb5" visibility="hidden"/>';
  container.innerHTML = svg(w,rows*h,cursor+content);
  container.setAttribute("aria-label", exercise.groups.map((n,i) => "Beat "+(i+1)+", "+n+" strokes").join(". ") + ". " + exercise.notes.map(note => note.hand).join(" "));
  const cursorNode = container.querySelector(".cursor");
  const nodes = [...container.querySelectorAll(".note")];
  let last = -1;
  return {
    move(index) {
      if (last === index) return;
      nodes[last]?.classList.remove("current");
      if(index<0) cursorNode.setAttribute("visibility","hidden");
      else {
        const p = points[index];
        cursorNode.setAttribute("visibility","visible");
        cursorNode.setAttribute("x",p.x-11);
        cursorNode.setAttribute("y",p.y-45);
        nodes[index].classList.add("current");
      }
      last = index;
    },
    mark(index, ok) { nodes[index]?.classList.add(ok ? "played" : "miss"); },
    clear() { for (const node of nodes) node.classList.remove("played","miss"); }
  };
}
