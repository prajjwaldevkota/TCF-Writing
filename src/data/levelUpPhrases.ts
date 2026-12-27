export interface LevelUpEntry {
  category: { en: string; fr: string };
  b1: string;
  b2_c1: string;
  note: { en: string; fr: string };
}

/** Curated NCLC 7+ (B2/C1) upgrades shown in the Examples tab. */
export const LEVEL_UP_DATA: Record<string, LevelUpEntry[]> = {
  task1: [
    {
      category: { en: "Greeting & Opening", fr: "Entrée en matière et objet" },
      b1: "Je vous écris pour vous demander si...",
      b2_c1: "Je me permets de vous solliciter afin de recueillir de plus amples informations au sujet de...",
      note: {
        en: "Uses polite reflexives ('se permettre de') and formal vocabulary ('solliciter', 'au sujet de').",
        fr: "Recours à la formule de politesse soutenue ('se permettre de') et au lexique formel ('solliciter', 'au sujet de').",
      },
    },
    {
      category: { en: "Nuanced Cause & Reason", fr: "Justification et cause nuancée" },
      b1: "Parce que c'est très important pour mon voyage...",
      b2_c1: "Étant donné que ce séjour revêt une importance capitale à mes yeux...",
      note: {
        en: "Replaces basic 'parce que' with causal participial connectors ('étant donné que') and idiomatic expression ('revêtir une importance').",
        fr: "Remplace 'parce que' par un connecteur causal soutenu ('étant donné que') et la locution verbale 'revêtir une importance'.",
      },
    },
    {
      category: { en: "Diplomatic Closing", fr: "Prise de congé et remerciements" },
      b1: "Merci beaucoup et répondez-moi vite.",
      b2_c1: "En vous remerciant par avance pour l'attention accordée à ma requête, je vous prie d'agréer mes salutations distinguées.",
      note: {
        en: "Uses a gerund opening and the classic formal closing formula required for official writing.",
        fr: "Utilisation du gérondif introductif et de la formule de politesse officielle pour les courriers formels.",
      },
    },
  ],
  task2: [
    {
      category: { en: "Chronological Narrative", fr: "Progression temporelle et narration" },
      b1: "D'abord je suis allé là-bas et après j'ai vu beaucoup de choses.",
      b2_c1: "Dès mon arrivée sur les lieux, je fus frappé par la diversité des paysages qui s'offraient à mon regard.",
      note: {
        en: "Replaces repetitive 'd'abord... après' with a temporal locator ('Dès mon arrivée...') and descriptive imagery.",
        fr: "Évite l'enchaînement plat 'd'abord/après' au profit d'un marqueur d'immédiateté ('dès mon arrivée') et d'un enrichissement lexical.",
      },
    },
    {
      category: { en: "Personal Reflection", fr: "Prise de recul et évaluation personnelle" },
      b1: "C’était bien et je recommande cette expérience à tout le monde.",
      b2_c1: "Cette expérience s'est révélée particulièrement enrichissante, à telle enseigne que je ne saurais trop la recommander.",
      note: {
        en: "Expresses consequence with an advanced connector ('à telle enseigne que') and the polite conditional ('je ne saurais trop').",
        fr: "Exprime la conséquence soutenue ('à telle enseigne que') et la nuance au conditionnel présent ('je ne saurais trop').",
      },
    },
    {
      category: { en: "Contrast & Plot Twist", fr: "Péripétie et contraste narratif" },
      b1: "Mais il y a eu un problème imprévu avec notre transport.",
      b2_c1: "Toutefois, un contretemps logistique majeur est venu bousculer le déroulement initial de notre expédition.",
      note: {
        en: "Replaces 'problème' with 'contretemps logistique majeur' and uses 'venir + infinitif' for narrative dynamism.",
        fr: "Substitue au mot passe-partout 'problème' un vocabulaire ciblé ('contretemps') et la tournure stylistique 'est venu bousculer'.",
      },
    },
  ],
  task3: [
    {
      category: { en: "Synthesis of Viewpoints", fr: "Synthèse des deux documents" },
      b1: "Le document 1 dit que le télétravail est bien alors que le document 2 dit le contraire.",
      b2_c1: "Tandis que le premier document met en exergue les vertus émancipatrices du télétravail, le second en dénonce les dérives insidieuses sur la cohésion d’équipe.",
      note: {
        en: "Balanced antithesis using 'Tandis que' with precise analytical verbs ('mettre en exergue', 'dénoncer les dérives').",
        fr: "Antithèse équilibrée articulée par 'Tandis que' avec verbes analytiques ('mettre en exergue', 'dénoncer les dérives').",
      },
    },
    {
      category: { en: "Nuanced Concession", fr: "Concession et réfutation nuancée" },
      b1: "Même si les gens n'aiment pas cela, moi je pense que c'est une bonne chose.",
      b2_c1: "Bien que ces réticences soient légitimes, force est de constater que les retombées positives prévalent à long terme.",
      note: {
        en: "Employs the subjunctive after 'bien que' coupled with the impersonal rhetorical formula 'force est de constater'.",
        fr: "Concession avec subjonctif obligatoire ('soient') et formule rhétorique impersonnelle ('force est de constater').",
      },
    },
    {
      category: { en: "Position Defense", fr: "Prise de position argumentée" },
      b1: "À mon avis, le gouvernement doit obliger les entreprises à faire attention.",
      b2_c1: "Il m’apparaît impérieux que les pouvoirs publics instaurent un cadre régulateur concerté plutôt qu’une contrainte arbitraire.",
      note: {
        en: "Replaces repetitive 'à mon avis' with 'il m’apparaît impérieux que + subjonctif' ('instaurent') and antithetical contrast.",
        fr: "Élève le registre avec la tournure impersonnelle exigeant le subjonctif ('instaurent') et un contraste d’idées percutant.",
      },
    },
  ],
};

/** Starter high-leverage B2/C1 phrases for PhraseBank and Guided Practice. */
export const TCF_STARTER_PHRASES: { text: string; cue: string }[] = [
  { text: "Tandis que le premier auteur souligne..., le second met en garde contre...", cue: "Task 3 · Contrast both viewpoints" },
  { text: "Bien que cette approche soit séduisante, elle comporte certaines limites.", cue: "Concession with subjunctive (B2/C1)" },
  { text: "En revanche,", cue: "Introduce a direct contrast" },
  { text: "Force est de constater que", cue: "Introduce a strong observation" },
  { text: "Ce qui permet non seulement de..., mais aussi de...", cue: "Develop a linked consequence" },
  { text: "Il conviendrait donc de", cue: "Propose a measured recommendation" },
  { text: "Je me permets de vous écrire afin de", cue: "Task 1 · Formal opening" },
  { text: "Cette expérience s’est révélée particulièrement enrichissante.", cue: "Task 2 · Evaluate an experience" },
  { text: "Pour ma part, j’estime que", cue: "Task 3 · State personal position" },
  { text: "À condition que", cue: "Introduce a condition + subjunctive" },
];
