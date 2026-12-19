// Mono 16-bit WAV. The samples never enter the score request or session JSON.
export function waveFile({chunks,sampleRate}) {
  const size = chunks.reduce((sum,part) => sum + (part.byteLength ?? part.size),0);
  if (!size) return null;
  const buffer = new ArrayBuffer(44);
  const header = new DataView(buffer);
  const tag = (offset,word) => [...word].forEach((c,i)=>header.setUint8(offset+i,c.charCodeAt(0)));
  tag(0,"RIFF");
  header.setUint32(4,36+size,true);
  tag(8,"WAVE");
  tag(12,"fmt ");
  header.setUint32(16,16,true);
  header.setUint16(20,1,true);
  header.setUint16(22,1,true);
  header.setUint32(24,sampleRate,true);
  header.setUint32(28,sampleRate*2,true);
  header.setUint16(32,2,true);
  header.setUint16(34,16,true);
  tag(36,"data");
  header.setUint32(40,size,true);
  return new Blob([buffer,...chunks],{type:"audio/wav"});
}

export function chooseBest(best, row, blob, provisional = false) {
  if (row.metrics.mode !== "mic" || !Number.isInteger(row.score) || row.score<1 || row.score>100) return best;
  if (best?.at === row.at) {
    // Scoring can finish after a provisional save or after a retry.
    return provisional || best.ai || !row.ai ? best : {...best,score:row.score,ai:row.ai};
  }
  if (!blob?.size) return best;
  if (best) {
    // The coach can shift either score by up to three. Keep close calls in
    // memory until the response arrives, so a lower score never replaces a best.
    if (provisional && row.score <= best.score + 6) return best;
    if (row.score < best.score || (row.score === best.score && row.at >= best.at)) return best;
  }
  const {at,score,ai,metrics:{bpm,level}} = row;
  return {at,score,ai,bpm,level,blob};
}

// Read, compare and replace in one transaction, even across browser tabs.
// Only one audio blob is retained. A failed write leaves the old take intact.
export function bestRecording(change) {
  return new Promise((resolve,reject) => {
    const open = indexedDB.open("drumroom-audio",1);
    open.onupgradeneeded = () => open.result.createObjectStore("takes");
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error("Recording store blocked"));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("takes",change ? "readwrite" : "readonly");
      const store = tx.objectStore("takes");
      const read = store.get("best");
      let result;
      read.onsuccess = () => {
        const old = read.result;
        result = change ? change(old) : old;
        if (result === old) return;
        if (result) store.put(result,"best");
        else store.delete("best");
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
