/**
 * The Duebird button: a bookmark that hands over the visible text of the page it is clicked on.
 * It reads what the student sees, once, when clicked. It never signs in, follows links or sends forms.
 */
const SOURCE = `(function(){
var out=[],cut=0,max=400000;
function take(w){try{var d=w.document;if(!d||!d.body)return;out.push(d.body.innerText);
for(var i=0;i<w.frames.length;i++)take(w.frames[i])}catch(e){cut++}}
take(window);
var t=out.join("\\n"),more=t.length>max?1:0;
t=t.slice(0,max);
function pack(){return encodeURIComponent(JSON.stringify({v:1,t:t.replace(/[\\ud800-\\udbff]$/,""),u:location.origin+location.pathname,l:Math.round(performance.timeOrigin),f:cut,m:more}))}
var data=pack();
while(data.length>1900000){t=t.slice(0,Math.floor(t.length*0.8));more=1;data=pack()}
var w=window.open(APP+"#grab="+data);
if(!w)alert("Allow pop-ups for this page, then click the Duebird button again.");
})()`;

export const appUrl = () => location.origin + location.pathname;
export const grabLink = () =>
  `javascript:${encodeURIComponent(SOURCE.replace(/\n/g, '').replace('APP', JSON.stringify(appUrl())))}`;

export interface Grabbed {
  text: string;
  url: string;
  loadedAt: Date;
  /** Parts of the page that could not be read. */
  hidden: number;
  cut: boolean;
}

export function readGrab(hash: string): Grabbed | null {
  if (!hash.startsWith('#grab=')) return null;
  try {
    const d = JSON.parse(decodeURIComponent(hash.slice(6))) as Record<string, unknown>;
    if (d.v !== 1 || typeof d.t !== 'string' || typeof d.u !== 'string' || typeof d.l !== 'number')
      return null;
    const loadedAt = new Date(d.l);
    // A page cannot have been loaded in the future. Believing it would keep a check fresh forever.
    if (Number.isNaN(loadedAt.getTime()) || d.l > Date.now() + 120_000) return null;
    return {
      text: d.t.slice(0, 400_000),
      url: d.u.slice(0, 500),
      loadedAt,
      hidden: Number(d.f) || 0,
      cut: d.m === 1,
    };
  } catch {
    return null;
  }
}
