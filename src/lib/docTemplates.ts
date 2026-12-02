// Plantilles de document: un punt de partida amb portada dissenyada (formes lliures), estil de pàgina i apartats.
// Cada plantilla és Markdown normal de Quire Notes: un cop creat, el document és teu i ho pots canviar tot.
import { PAGEBREAK_MD } from "../editor/pagebreak";
import { freeToMarkdown, newFreeId, type FreeBoxAttrs } from "../editor/freebox";
import { TEMPLATES } from "./page";
import { t } from "../i18n";

export type DocTemplate = {
  id: string;
  name: string;
  desc: string;
  /** Títol del document nou. */
  title: string;
  /** `page:` del frontmatter. */
  page: Record<string, unknown>;
  /** Formes i textos lliures (per a la vista prèvia i el document). */
  boxes: Omit<FreeBoxAttrs, "id">[];
  body: string;
};

type B = Omit<FreeBoxAttrs, "id">;
const shape = (o: Partial<B> & Pick<B, "x" | "y" | "w" | "h" | "shape">): B => ({ page: 1, text: "", ...o });
/** Un quadre de text sense fons (una forma sense farciment ni contorn). */
const text = (o: Partial<B> & Pick<B, "x" | "y" | "w" | "h" | "text">): B => ({ page: 1, shape: "rect", fill: "none", stroke: "none", ...o });

const year = () => new Date().getFullYear();
const course = () => {
  const d = new Date();
  const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${y + 1}`;
};

export function docTemplates(): DocTemplate[] {
  const green = "#3f6656";
  const cream = "#f6f0e4";
  const blue = "#2f5d8a";
  return [
    {
      id: "tfg",
      name: t("Treball de Fi de Grau"),
      desc: t("Portada, índex automàtic i els apartats habituals d'un TFG o TFM."),
      title: t("Títol del treball"),
      page: { ...TEMPLATES["Treball acadèmic"], tpl: "Personalitzada", showTitle: false, hcolor: green },
      boxes: [
        shape({ shape: "rect", x: 0, y: 0, w: 210, h: 128, fill: green, z: 0 }),
        shape({ shape: "rtri", x: 0, y: 127, w: 210, h: 34, fill: green, rot: 180, z: 1 }),
        text({ x: 22, y: 44, w: 166, h: 10, text: t("TREBALL DE FI DE GRAU"), fs: 11, bold: true, ta: "l", ink: "#cfe0d6", z: 2 }),
        text({ x: 22, y: 56, w: 166, h: 34, text: t("Títol del treball"), fs: 32, bold: true, ta: "l", ink: "#ffffff", z: 3 }),
        text({ x: 22, y: 100, w: 166, h: 14, text: t("Subtítol o pregunta de recerca"), fs: 14, ta: "l", ink: cream, z: 4 }),
        shape({ shape: "line", x: 22, y: 214, w: 50, h: 4, stroke: green, sw: 1.2, z: 5 }),
        text({ x: 22, y: 220, w: 166, h: 26, text: t("Autor/a: Nom Cognom Cognom\nTutor/a: Nom Cognom\nGrau en …\nCurs {c}", { c: course() }), fs: 12, ta: "l", ink: "#2c2721", z: 6 }),
      ],
      body: [
        PAGEBREAK_MD,
        "::: toc\n:::",
        PAGEBREAK_MD,
        `# ${t("Resum")}`,
        t("Explica en un paràgraf de què tracta el treball, com l'has fet i què n'has tret."),
        `# ${t("Introducció")}`,
        t("Presenta el tema, per què és important i què vols aconseguir."),
        `# ${t("Objectius")}`,
        `- ${t("Objectiu general")}\n- ${t("Objectius específics")}`,
        `# ${t("Metodologia")}`,
        t("Com has treballat: fases, eines i fonts."),
        `# ${t("Desenvolupament")}`,
        t("El cos del treball. Afegeix-hi tants apartats com calgui."),
        `# ${t("Conclusions")}`,
        t("Què has après i què faries a continuació."),
        `# ${t("Bibliografia")}`,
        t("Cita les fonts amb el botó + → Citació i la bibliografia es farà sola."),
      ].join("\n\n"),
    },
    {
      id: "informe",
      name: t("Informe"),
      desc: t("Capçalera amb color, resum i apartats per a un informe de feina o de classe."),
      title: t("Títol de l'informe"),
      page: { ...TEMPLATES.Informe, tpl: "Personalitzada", hcolor: blue, m: { t: 24, b: 22, l: 25, r: 25 } },
      boxes: [
        shape({ shape: "rect", x: 0, y: 0, w: 210, h: 37, fill: "#e3e9f1", back: true, z: 0 }),
        shape({ shape: "rect", x: 0, y: 37, w: 210, h: 1.6, fill: blue, back: true, z: 1 }),
        text({ x: 25, y: 9, w: 160, h: 8, text: t("INFORME · {y}", { y: year() }), fs: 9, bold: true, ta: "l", ink: blue, z: 2 }),
      ],
      body: [
        `# ${t("Resum")}`,
        t("Les conclusions principals en tres o quatre línies, per a qui només llegeixi això."),
        `# ${t("Context")}`,
        t("Per què es fa aquest informe i què se'n vol saber."),
        `# ${t("Resultats")}`,
        `| ${t("Indicador")} | ${t("Valor")} | ${t("Comentari")} |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |`,
        `# ${t("Conclusions i propers passos")}`,
        `- ${t("Primera conclusió")}\n- ${t("Següent pas")}`,
      ].join("\n\n"),
    },
    {
      id: "cv",
      name: t("Currículum"),
      desc: t("Una columna lateral amb les dades de contacte i l'experiència a la dreta."),
      title: t("Nom Cognom"),
      page: { tpl: "Personalitzada", font: "Inter", hfont: "Instrument Sans", pt: 10, lh: 1.45, hcolor: green, header: "", footer: "", m: { t: 22, b: 18, l: 80, r: 18 }, hnum: false, firstNoHeader: true },
      boxes: [
        shape({ shape: "rect", x: 0, y: 0, w: 66, h: 297, fill: green, back: true, z: 0 }),
        shape({ shape: "ellipse", x: 13, y: 18, w: 40, h: 40, fill: cream, back: true, z: 1 }),
        text({ x: 13, y: 33, w: 40, h: 10, text: t("Foto"), fs: 10, ink: green, back: true, z: 2 }),
        text({
          x: 9,
          y: 70,
          w: 50,
          h: 64,
          text: t("CONTACTE\nnom@correu.cat\n+34 600 000 000\nBarcelona\n\nIDIOMES\nCatalà · natiu\nCastellà · natiu\nAnglès · B2\n\nEINES\nWord, Excel, Canva\nPython, SQL"),
          fs: 9.5,
          ta: "l",
          ink: cream,
          back: true,
          z: 3,
        }),
      ],
      body: [
        t("Professió o títol · una frase que digui què saps fer i què busques."),
        `## ${t("Experiència")}`,
        `**${t("Càrrec")}** · ${t("Empresa")} · 2024 – ${t("actualitat")}\n\n- ${t("Què hi feies i què vas aconseguir, amb xifres si pots.")}`,
        `**${t("Càrrec")}** · ${t("Empresa")} · 2022 – 2024\n\n- ${t("Una o dues fites concretes.")}`,
        `## ${t("Formació")}`,
        `**${t("Grau en …")}** · ${t("Universitat")} · 2020 – 2024`,
        `## ${t("Projectes")}`,
        `- **${t("Nom del projecte")}**: ${t("què és i quin paper hi vas tenir.")}`,
      ].join("\n\n"),
    },
    {
      id: "carta",
      name: t("Carta"),
      desc: t("Carta formal amb les teves dades a dalt i espai per a la signatura."),
      title: t("Carta"),
      page: { ...TEMPLATES.Carta, tpl: "Personalitzada", showTitle: false, m: { t: 52, b: 30, l: 30, r: 30 } },
      boxes: [
        text({ x: 30, y: 18, w: 150, h: 18, text: t("Nom Cognom\nAdreça · Ciutat\ncorreu@exemple.cat · 600 000 000"), fs: 9.5, ta: "r", ink: "#5e554a", z: 0 }),
        shape({ shape: "line", x: 30, y: 38, w: 150, h: 4, stroke: green, sw: 0.6, z: 1 }),
      ],
      body: [
        `::: align=right\n${t("Barcelona, {d}", { d: new Date().toLocaleDateString("ca", { day: "numeric", month: "long", year: "numeric" }) })}\n:::`,
        `${t("Benvolgut senyor, benvolguda senyora,")}`,
        t("Us escric per…"),
        t("Explica aquí el motiu de la carta."),
        t("Atentament,"),
        t("Nom Cognom"),
      ].join("\n\n"),
    },
    {
      id: "portada",
      name: t("Portada creativa"),
      desc: t("Una portada amb formes i colors per a qualsevol treball, i el document en blanc a continuació."),
      title: t("Títol del projecte"),
      page: { tpl: "Personalitzada", showTitle: false, hcolor: green },
      boxes: [
        shape({ shape: "ellipse", x: 128, y: -36, w: 120, h: 120, fill: "#e8b84a", z: 0 }),
        shape({ shape: "wave", x: 0, y: 212, w: 210, h: 85, fill: green, z: 1 }),
        shape({ shape: "ellipse", x: -22, y: 186, w: 62, h: 62, fill: "#d9774b", op: 0.9, z: 2 }),
        text({ x: 22, y: 100, w: 166, h: 40, text: t("Títol del projecte"), fs: 40, bold: true, ta: "l", ink: "#2c2721", z: 3 }),
        text({ x: 22, y: 152, w: 166, h: 14, text: t("Subtítol · Autor/a · {y}", { y: year() }), fs: 14, ta: "l", ink: "#5e554a", z: 4 }),
      ],
      body: [PAGEBREAK_MD, `# ${t("Introducció")}`, t("Comença a escriure aquí.")].join("\n\n"),
    },
  ];
}

/** El cos Markdown del document nou: les formes de la portada i el text. */
export function templateBody(tp: DocTemplate): string {
  const free = tp.boxes.map((b) => freeToMarkdown({ ...b, id: newFreeId() } as FreeBoxAttrs));
  return [tp.body, ...free].join("\n\n") + "\n";
}
