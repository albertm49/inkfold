// Biblioteca d'exemple per provar Quire Notes sense haver de preparar res.
import { newDocContent } from "./doc";

type SampleDoc = { folder: string; title: string; tags: string[]; status: string; body: string };

export const SAMPLE_FOLDERS = ["Assaigs", "Feina", "Feina/Reunions", "Lectures", "Diari", "Entrada"];

const DOCS: SampleDoc[] = [
  { folder: "Assaigs", title: "Elogi de la lentitud", tags: ["assaig", "atenció"], status: "esborrany", body:
`## Per què escric a poc a poc

Fa temps que sospito que el temps lent és l'únic temps en què penso de debò. Quan escric de pressa, ordeno frases; quan escric a poc a poc, ordeno idees. La diferència no es veu a la pàgina, però es nota en el que queda després.

Pel que fa a les eines, ho he provat gairebé tot. A part de la llibreta, cap programa m'ha deixat escriure sense interrupcions: notificacions, menús que s'obren sols, correctors que subratllen cada paraula abans que acabi la frase.

> Escriure és tornar a mirar el que ja havíem vist sense adonar-nos-en.

## Tres condicions

- Una pàgina que no em demani res.
- Les notes a tocar, però fora de la vista.
- Poder trobar qualsevol frase antiga en segons.

He d'acceptar que la lentitud té un cost. Però és essencial no confondre lentitud amb deixadesa: el temps lent és un temps atent.

Ho vaig començar a pensar llegint [[Ritme i atenció]], i ho vaig continuar a [[Escriure a mà]].` },
  { folder: "Assaigs", title: "Escriure a mà", tags: ["assaig", "eines"], status: "revisat", body:
`La llibreta té una virtut que cap pantalla no ha copiat: no em deixa esborrar del tot. El que ratllo continua allà, i de vegades és el millor del dia.

Quan passo les notes a net, el temps lent torna a aparèixer. Copiar és rellegir, i rellegir és decidir què val la pena.

## El que vull conservar a l'ordinador

- Marges amples i una lletra que convidi a llegir.
- Notes ràpides que no s'hagin de classificar al moment.
- Enllaços entre idees, com fletxes al marge.` },
  { folder: "Lectures", title: "Ritme i atenció", tags: ["lectura", "atenció"], status: "en curs", body:
`Notes de lectura sobre com l'atenció s'organitza en ritmes. La idea central: no ens concentrem de manera contínua, sinó per onades d'entre vint i quaranta minuts.

## Idees per aprofitar

- Treballar en blocs curts i protegir-los de les interrupcions.
- El temps lent no és temps perdut: és quan es consolida el que hem après.
- Les pauses també formen part de la feina.

> Una distracció breu costa molt més que el temps que dura.` },
  { folder: "Lectures", title: "Notes sobre Mercè Rodoreda", tags: ["lectura", "literatura"], status: "en curs", body:
`Rellegint *La plaça del Diamant*. M'interessa com el ritme de les frases imita el pensament de la Colometa: frases llargues encadenades amb «i», amb poca puntuació, com qui parla sense aturar-se.

Anotacions per a un possible assaig:

- La repetició com a manera de recordar.
- Els objectes quotidians que carreguen la memòria.
- El temps lent de la postguerra, que la novel·la fa sentir sense explicar-lo.` },
  { folder: "Feina", title: "Pla del trimestre", tags: ["planificació"], status: "en curs", body:
`## Objectius fins al març

1. Tancar l'informe de resultats abans del 15 de desembre.
2. Preparar la presentació per a l'equip de producte.
3. Reservar dues tardes a la setmana per a temps lent: lectura i escriptura sense reunions.

## Seguiment

\`\`\`
Estat: 2 de 3 objectius en marxa
Proper punt de control: 9 de gener
\`\`\`` },
  { folder: "Feina/Reunions", title: "Reunió 14 de novembre", tags: ["reunió"], status: "tancat", body:
`**Assistents:** Laia, Pau, Marta i jo.

## Acords

- La Marta revisa l'informe de resultats abans de divendres.
- Provar de no fer reunions els dimecres a la tarda.` },
  { folder: "Feina/Reunions", title: "Reunió 21 de novembre", tags: ["reunió"], status: "en curs", body:
`**Assistents:** Laia, Marta i jo. En Pau s'excusa.

## Acords

- La presentació serà curta: deu diapositives com a màxim.
- Els dimecres sense reunions funcionen. L'equip demana mantenir aquest temps lent.` },
  { folder: "Diari", title: "Novembre", tags: ["diari"], status: "en curs", body:
`**Dia 3.** Primer dia de pluja. He escrit dues hores seguides sense mirar el mòbil.

**Dia 12.** Idea per a un assaig: la memòria dels objectes. Lligar-ho amb la Rodoreda.

**Dia 20.** Tinc la sensació que el temps lent em fa més precís, no més lent.` },
  { folder: "", title: "Benvinguda a Quire Notes", tags: [], status: "idea", body:
`Això és un document de prova. Tot el que escrius es desa sol en un fitxer Markdown d'aquesta carpeta.

## Proves ràpides

- Selecciona text per veure la barra de format.
- Escriu **/** a l'inici d'una línia buida per inserir títols, llistes, cites o codi.
- Prem **⌘J** per apuntar una nota ràpida des de qualsevol lloc.
- Prem **⌘⇧F** per cercar una frase dins d'una carpeta. Prova amb «temps lent».
- Arrossega documents d'una carpeta a una altra a la barra lateral.` },
];

const NOTES = [
  "Provar d'escriure els dimecres a la tarda, sense connexió. #hàbits",
  "Títol possible: «La memòria dels objectes». Començar per la capsa de botons de l'àvia. #assaig",
  "Comprar una llibreta de punts A5.",
];

export async function writeSample(api: {
  createFolder: (p: string, n: string) => Promise<string>;
  createDoc: (f: string, t: string, c: string) => Promise<string>;
  createNote: (c: string) => Promise<string>;
}) {
  for (const f of SAMPLE_FOLDERS) {
    const i = f.lastIndexOf("/");
    await api.createFolder(i < 0 ? "" : f.slice(0, i), i < 0 ? f : f.slice(i + 1));
  }
  for (const d of DOCS) await api.createDoc(d.folder, d.title, newDocContent(d.title, d.body, { tags: d.tags, status: d.status }));
  for (const n of NOTES) await api.createNote(n + "\n");
}
