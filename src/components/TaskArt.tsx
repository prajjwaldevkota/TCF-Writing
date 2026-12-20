import type { TaskKey } from "../types/exam";

export function TaskArt({ task }: { task: TaskKey }) {
  return <svg className="task-art" aria-hidden="true" viewBox="0 0 150 94" fill="none"
    stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="82" cy="83" rx="47" ry="4" fill="currentColor" opacity=".13" stroke="none"/>
    {task === "task1" ? <g transform="rotate(-10 76 48)">
      <path d="M36 37 76 9l40 28v43H36Z" fill="#91af99"/>
      <path d="M46 56V16h60v40L76 71Z" fill="#fff9e9"/>
      <path d="M55 27h23m-23 8h41m-41 8h33"/>
      <path d="m36 37 40 27 40-27v43H36Z" fill="#d0ddbc"/>
      <path d="m36 80 35-26q5-4 10 0l35 26Z" fill="#b2caac"/>
      <circle cx="76" cy="58" r="7" fill="#d98460"/>
      <path d="M23 40h-9m11 9H7m15 9h-9"/>
    </g> : task === "task2" ? <g transform="rotate(8 80 48)">
      <path d="M42 27v-7h14v7m7 0 5-11h29l6 11" fill="#d8905b"/>
      <rect x="32" y="27" width="94" height="51" rx="8" fill="#fff1cc"/>
      <path d="M32 41h94v25H32Z" fill="#cb7851"/>
      <circle cx="81" cy="53" r="25" fill="#fff1cc"/>
      <circle cx="81" cy="53" r="18" fill="#59594a"/>
      <circle cx="81" cy="53" r="12" fill="#96aaa1"/>
      <path d="M74 52q1-6 7-7" stroke="#fff9e9" strokeWidth="4"/>
      <path d="M114 34h3M23 18l-7-5m15 0-2-8m-9 22-9 1"/>
    </g> : <g>
      <path d="M69 38h51q10 0 10 10v18q0 8-10 8h-4l3 11-17-11H69q-10 0-10-10V48q0-10 10-10Z" fill="#ccabb3"/>
      <path d="M35 13h56q10 0 10 10v22q0 10-10 10H56L37 69l3-14h-5q-11 0-11-10V23q0-10 11-10Z" fill="#fff7e7"/>
      <path d="M42 29h40M42 39h26m47-15 7-7m-11 1 1-9m10 21 8-1"/>
      <path d="M81 64h1m9 0h1m9 0h1" strokeWidth="5"/>
    </g>}
  </svg>;
}
