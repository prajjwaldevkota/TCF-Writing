import { useRef, useState } from "react";
import { BookmarkPlus, Sparkles, Trash2 } from "lucide-react";
import { useWorkspace } from "../context/WorkspaceContext";
import { PHRASES, phraseList, type Phrase, type WorkspaceStorage } from "../utils/workspaceStorage";
import { matchesCorrection } from "../utils/correctionDrill";
import { TCF_STARTER_PHRASES } from "../data/levelUpPhrases";
import { AccentBar } from "./AccentBar";

function read(store: WorkspaceStorage) {
  return phraseList(JSON.parse(store.getItem(PHRASES) || "[]"));
}

function PhraseForm({ en, initial = "", onSave }: {
  en: boolean; initial?: string; onSave: (phrases: Phrase[]) => void;
}) {
  const { store } = useWorkspace();
  const [text, setText] = useState(initial);
  const [cue, setCue] = useState("");
  const [notice, setNotice] = useState("");
  return <form className="phrase-form" onSubmit={event => {
    event.preventDefault();
    try {
      const previous = read(store);
      const next = phraseList(previous, [{ text, cue }]);
      if (next.length === previous.length) {
        setNotice(en ? "This phrase is already saved." : "Cette expression est déjà enregistrée.");
        return;
      }
      store.setItem(PHRASES, JSON.stringify(next));
      setText(""); setCue("");
      setNotice(en ? "Phrase saved." : "Expression enregistrée.");
      onSave(next);
    } catch { setNotice(en ? "Could not save. Check browser storage." : "Échec de l’enregistrement. Vérifiez le stockage du navigateur."); }
  }}>
    <label>{en ? "French phrase" : "Expression en français"}
      <input required lang="fr" maxLength={500} value={text} placeholder="En revanche" onChange={e => setText(e.target.value)} />
    </label>
    <label>{en ? "Recall cue" : "Indice pour la révision"}
      <input required maxLength={500} value={cue} placeholder={en ? "Introduce a contrast" : "Marquer une opposition"} onChange={e => setCue(e.target.value)} />
    </label>
    <button className="button secondary" disabled={!text.trim() || !cue.trim() || text.length > 500}>{en ? "Save phrase" : "Enregistrer"}</button>
    {notice && <small role="status">{notice}</small>}
  </form>;
}

export function SavePhrase({ text, en }: { text: string; en: boolean }) {
  const [saved, setSaved] = useState(false);
  if (saved) return <a href="#/notebook/phrases" className="text-button">{en ? "Saved · Open phrase bank" : "Enregistrée · Voir mes expressions"}</a>;
  return <details className="save-phrase">
    <summary><BookmarkPlus size={16}/>{en ? "Save to phrase bank" : "Ajouter à mes expressions"}</summary>
    {text.length > 500 && <p className="footnote">{en
      ? "Copy a short excerpt from the example above and paste it into the phrase field."
      : "Copiez un court extrait de l’exemple ci-dessus et collez-le dans le champ de l’expression."}</p>}
    <PhraseForm en={en} initial={text.length <= 500 ? text : ""} onSave={() => setSaved(true)} />
  </details>;
}

export function PhraseBank({ en }: { en: boolean }) {
  const { store } = useWorkspace();
  const [items, setItems] = useState(() => { try { return read(store); } catch { return null; } });
  const [index, setIndex] = useState<number | null>(null);
  const [attempt, setAttempt] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState(false);
  const [starterNotice, setStarterNotice] = useState("");
  const recallInputRef = useRef<HTMLInputElement>(null);
  if (!items) return <p role="alert">{en ? "Could not load phrases." : "Impossible de lire les expressions."}</p>;
  const card = index === null ? null : items[index];
  function move(next: number | null) {
    setIndex(next); setAttempt(""); setRevealed(false);
  }
  function loadStarters() {
    try {
      const previous = read(store);
      const next = phraseList(previous, TCF_STARTER_PHRASES);
      const added = next.length - previous.length;
      store.setItem(PHRASES, JSON.stringify(next));
      setItems(next);
      setStarterNotice(
        added > 0
          ? en ? `Added ${added} TCF B2/C1 starter phrases.` : `${added} expressions clés B2/C1 ajoutées.`
          : en ? "All starter phrases are already in your bank." : "Toutes les expressions clés sont déjà enregistrées.",
      );
    } catch {
      setError(true);
    }
  }
  return <details className="panel phrase-bank" id="phrases" open={location.hash === "#/notebook/phrases"}>
    <summary>{en ? "My phrase bank" : "Mes expressions"} · {items.length}</summary>
    {card && index !== null ? <form className="phrase-recall" onSubmit={event => {
      event.preventDefault();
      if (!revealed) setRevealed(true);
      else move(index + 1 < items.length ? index + 1 : null);
    }}>
      <small>{index + 1} / {items.length}</small>
      {!revealed && (
        <AccentBar
          compact
          en={en}
          onInsert={(char) => {
            const el = recallInputRef.current;
            if (!el) { setAttempt((prev) => prev + char); return; }
            const start = el.selectionStart ?? attempt.length;
            const end = el.selectionEnd ?? attempt.length;
            setAttempt(attempt.slice(0, start) + char + attempt.slice(end));
            requestAnimationFrame(() => {
              el.focus();
              el.setSelectionRange(start + char.length, start + char.length);
            });
          }}
        />
      )}
      <label>{card.cue}<input ref={recallInputRef} key={card.id} lang="fr" spellCheck={false} autoComplete="off" value={attempt} readOnly={revealed}
        placeholder={en ? "Write the phrase from memory" : "Écrivez l’expression de mémoire"} onChange={e => setAttempt(e.target.value)} /></label>
      {revealed && <p role="status">{matchesCorrection(attempt, card.text) ? (en ? "Exact match" : "Réponse exacte") : (en ? "Saved phrase" : "Expression enregistrée")} · <strong lang="fr">{card.text}</strong></p>}
      <div className="row wrap">
        <button className="button primary">{!revealed ? (en ? "Reveal" : "Voir la réponse") : index + 1 < items.length ? (en ? "Next" : "Suivante") : (en ? "Finish" : "Terminer")}</button>
        <button type="button" className="text-button" onClick={() => move(null)}>{en ? "Back to list" : "Retour à la liste"}</button>
      </div>
    </form> : <>
      <PhraseForm en={en} onSave={setItems}/>
      <div className="row wrap">
        {items.length > 0 && <button className="button primary" onClick={() => move(0)}>{en ? "Practise phrases" : "Réviser mes expressions"}</button>}
        <button type="button" className="button secondary" onClick={loadStarters}>
          <Sparkles size={15} aria-hidden="true" />
          {en ? "Load B2/C1 starter phrases" : "Charger des expressions B2/C1"}
        </button>
      </div>
      {starterNotice && <small role="status">{starterNotice}</small>}
      {error && <p role="alert">{en ? "Could not remove phrase." : "Suppression impossible."}</p>}
      {items.map(item => <div className="phrase-line" key={item.id}>
        <div><strong lang="fr">{item.text}</strong><p className="muted">{item.cue}</p></div>
        <button className="icon-button" aria-label={(en ? "Remove " : "Supprimer ") + item.text} onClick={() => {
          if (!confirm(en ? "Remove this phrase?" : "Supprimer cette expression ?")) return;
          try {
            const next = read(store).filter(p => p.id !== item.id);
            store.setItem(PHRASES, JSON.stringify(next)); setItems(next); setError(false);
          } catch { setError(true); }
        }}><Trash2 size={16}/></button>
      </div>)}
    </>}
  </details>;
}
