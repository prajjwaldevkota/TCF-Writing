export interface WritingTemplate { id:string; title:string; task:0|1|2|3; body:string }
/** Parse the supplied document as inert text. Never render source HTML. */
export function parseWritingTemplates(markdown:string):WritingTemplate[] {
 const entries:WritingTemplate[]=[];let task:0|1|2|3=0;let current:WritingTemplate|undefined;
 for(const line of markdown.split(/\r?\n/)) {
  const section=line.match(/^# Task ([123])\b/);
  if(section){task=Number(section[1]) as 1|2|3;current=undefined;continue;}
  if(/^# Completed examples/.test(line)||/^# What to learn first/.test(line)){task=0;current=undefined;continue;}
  const heading=line.match(/^## (.+)$/);
  if(heading) {
   const inferred=heading[1].match(/Task ([123])/i);
   current={id:`template-${entries.length}`,title:heading[1],task:inferred?Number(inferred[1]) as 1|2|3:task,body:''};entries.push(current);
  } else if(current) current.body += line+'\n';
 }
 return entries.filter(e=>e.body.trim());
}
export function filterWritingTemplates(entries:WritingTemplate[],task:number,query:string) {
 const normalized=query.trim().toLocaleLowerCase();
 return entries.filter(e=>(task===0||e.task===task||e.task===0)&&(!normalized||(e.title+' '+templateTitle(e.title, false)+' '+e.body).toLocaleLowerCase().includes(normalized)));
}

const frenchTitles: Record<string, string> = {
  "T1-A": "Inviter ou proposer une sortie",
  "T1-B": "Décrire ou recommander un lieu ou un service",
  "T1-C": "Demander des renseignements ou de l’aide",
  "T1-D": "Publier une annonce ou chercher un partenaire",
  "T1-E": "Donner des consignes",
  "T1-F": "Signaler un problème et demander une solution",
  "T1-G": "Proposer une vente ou décrire un cadeau",
  "T1-H": "Donner des nouvelles",
  "T1-I": "Raconter une expérience ou annoncer une réussite",
  "T1-J": "Donner un témoignage personnel",
  "T2-A": "Raconter une sortie et donner son avis",
  "T2-B": "Rédiger une réclamation",
  "T2-C": "Présenter un logement en détail",
  "T2-D": "Présenter une personne que l’on admire",
  "T2-E": "Évaluer une initiative citoyenne",
  "T2-F": "Décrire un apprentissage ou une évolution",
  "T2-G": "Expliquer un changement d’habitudes",
  "T2-H": "Convaincre à partir de son expérience",
  "T2-I": "Annoncer un programme d’accueil",
  "T2-J": "Donner un avis argumenté",
  "T2-K": "Recommander un lieu et justifier son choix",
  "T2-L": "Présenter son métier",
  "T3-A": "Défendre une pratique sous certaines conditions",
  "T3-B": "S’opposer à une pratique ou à sa généralisation",
  "T3-C": "Choisir entre deux possibilités",
  "T3-D": "Proposer une solution adaptée à la situation",
  "Step 1": "Introduire la comparaison",
  "Task 3 theme bank": "Trouver des arguments par thème",
  "Example 1": "Exemple de tâche 1 · Une salle de sport",
  "Example 2": "Exemple de tâche 2 · Un cours en ligne",
  "Example 3": "Exemple de tâche 3 · La colocation",
  "What the review found": "Les sujets les plus fréquents",
  "Major subject themes across Tasks 1 and 2": "Thèmes des tâches 1 et 2",
  "Exam format and how to use these templates": "Format de l’examen et utilisation des modèles",
  "Final check before submitting a text": "Vérifier son texte avant de le rendre",
};

export function templateTitle(title: string, en: boolean) {
  const [code, description] = title.split(" — ");
  if (!en && frenchTitles[code]) return frenchTitles[code];
  return /^T[123]-[A-Z]$/.test(code) && description ? description : title;
}
