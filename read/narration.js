// Both ends use the same passage numbers. Keep the first clip short for quick playback.
export function passages({title, body}) {
  const parts=[];
  let part="";
  for (let line of (title+"\n\n"+body).replace(/\*/g,"").split(/\n+/)) {
    line=line.trim();
    if (!line) continue;
    while (line) {
      const size=parts.length ? 780 : 240;
      if (part && part.length+line.length+2>size) {
        parts.push(part);
        part="";
        continue;
      }
      if (line.length<=size) {
        part+=(part ? "\n\n" : "")+line;
        break;
      }
      const end=line.slice(0,size+1).match(/.*[.!?][”’"]?(?=\s)/)?.[0].length;
      const cut=end || (line.lastIndexOf(" ",size)>0 ? line.lastIndexOf(" ",size) : size);
      parts.push(line.slice(0,cut));
      line=line.slice(cut).trimStart();
    }
  }
  if (part) parts.push(part);
  return parts;
}
