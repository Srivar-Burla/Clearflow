// Plainsight themes. Each theme sets the colours, the font and the look of nodes, groups and lines.
// "paper" and "ink" follow the Linework design system (light and dark).

const FONT = '"Hanken Grotesk", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

// Group tints cycle in this order, so neighbouring groups are easy to tell apart.
const LIGHT_GROUPS = [
  { fill: '#f4f7fd', stroke: '#d6e0f5', title: '#2b59c3' },  // blue
  { fill: '#f2f8f4', stroke: '#d3e8db', title: '#1f7a4a' },  // green
  { fill: '#fbf6ee', stroke: '#efdfc4', title: '#a15c00' },  // amber
  { fill: '#f7f4fc', stroke: '#e1d8f2', title: '#6941c6' },  // violet
  { fill: '#fcf3f2', stroke: '#f1d6d3', title: '#c2362b' },  // red
  { fill: '#f1f7f8', stroke: '#d2e6e9', title: '#17707f' },  // teal
];
const DARK_GROUPS = [
  { fill: '#121a2c', stroke: '#24345a', title: '#8fb0ff' },
  { fill: '#10211a', stroke: '#1f4532', title: '#5fd39a' },
  { fill: '#241b0e', stroke: '#4a3618', title: '#e8b153' },
  { fill: '#1b1529', stroke: '#372b55', title: '#b9a2f5' },
  { fill: '#261413', stroke: '#4d2622', title: '#ff8f85' },
  { fill: '#0f2124', stroke: '#1e4249', title: '#5cc8d6' },
];

export const THEMES = {
  paper: {
    label: 'Paper', dark: false, font: FONT,
    bg: '#ffffff', nodeFill: '#ffffff', nodeStroke: '#dcdce1', text: '#0b0b0c', muted: '#6b6b72',
    edge: '#9f9fa8', edgeText: '#4a4a52', edgeLabelBg: '#ffffff', iconColor: '#3a3a40',
    shadow: 'rgba(11,11,12,0.08)', radius: 10, groups: LIGHT_GROUPS, groupShade: true,
    badge: { fill: '#f1f1f3', text: '#4a4a52' },
  },
  ink: {
    label: 'Ink', dark: true, font: FONT,
    bg: '#0b0b0c', nodeFill: '#16161a', nodeStroke: '#2c2c32', text: '#f2f2f3', muted: '#9d9da6',
    edge: '#5c5c64', edgeText: '#c4c4cb', edgeLabelBg: '#0b0b0c', iconColor: '#d6d6dc',
    shadow: 'rgba(0,0,0,0.5)', radius: 10, groups: DARK_GROUPS, groupShade: true,
    badge: { fill: '#232327', text: '#c4c4cb' },
  },
  blueprint: {
    label: 'Blueprint', dark: true, font: FONT,
    bg: '#0f2a4a', nodeFill: '#123257', nodeStroke: '#5d86b8', text: '#eef4ff', muted: '#a9c1e0',
    edge: '#7fa3cf', edgeText: '#dce8f8', edgeLabelBg: '#0f2a4a', iconColor: '#dce8f8',
    shadow: null, radius: 4, groupShade: true,
    groups: [{ fill: 'rgba(255,255,255,0.03)', stroke: '#3f6a9e', title: '#bcd3f0' }],
    badge: { fill: '#1b4373', text: '#dce8f8' },
  },
  print: {
    label: 'Print', dark: false, font: FONT,
    bg: '#ffffff', nodeFill: '#ffffff', nodeStroke: '#1a1a1a', text: '#000000', muted: '#444444',
    edge: '#1a1a1a', edgeText: '#000000', edgeLabelBg: '#ffffff', iconColor: '#000000',
    shadow: null, radius: 6, groupShade: false,
    groups: [{ fill: '#ffffff', stroke: '#8a8a8a', title: '#000000' }],
    badge: { fill: '#ffffff', text: '#000000', stroke: '#1a1a1a' },
  },
};

// Colours for status dots and badge tones, per light/dark.
export const TONES = {
  light: { blue: '#2b59c3', green: '#1f7a4a', amber: '#a15c00', red: '#c2362b', violet: '#6941c6', teal: '#17707f', grey: '#6b6b72' },
  dark: { blue: '#7aa2ff', green: '#4cc38a', amber: '#e0a43a', red: '#ff7b70', violet: '#b9a2f5', teal: '#5cc8d6', grey: '#9d9da6' },
};
export const STATUS_TONE = { ok: 'green', healthy: 'green', up: 'green', warn: 'amber', warning: 'amber', degraded: 'amber', error: 'red', down: 'red', failed: 'red', active: 'blue', running: 'blue', pending: 'grey', idle: 'grey', off: 'grey' };

// Theme variables for diagram types that Mermaid draws (sequence, ER, class, state, gantt and so on).
export function mermaidThemeVariables(t) {
  return {
    fontFamily: t.font,
    fontSize: '14px',
    background: t.bg,
    primaryColor: t.nodeFill,
    primaryBorderColor: t.nodeStroke,
    primaryTextColor: t.text,
    secondaryColor: t.groups[0].fill,
    secondaryBorderColor: t.groups[0].stroke,
    secondaryTextColor: t.text,
    tertiaryColor: t.dark ? t.nodeFill : '#f7f7f8',
    tertiaryBorderColor: t.groups[1 % t.groups.length].stroke,
    tertiaryTextColor: t.text,
    lineColor: t.edge,
    textColor: t.text,
    mainBkg: t.nodeFill,
    nodeBorder: t.nodeStroke,
    clusterBkg: t.groups[0].fill,
    clusterBorder: t.groups[0].stroke,
    titleColor: t.text,
    edgeLabelBackground: t.edgeLabelBg,
    actorBkg: t.nodeFill,
    actorBorder: t.nodeStroke,
    actorTextColor: t.text,
    actorLineColor: t.edge,
    signalColor: t.edgeText,
    signalTextColor: t.text,
    labelBoxBkgColor: t.nodeFill,
    labelBoxBorderColor: t.nodeStroke,
    labelTextColor: t.text,
    loopTextColor: t.muted,
    noteBkgColor: t.groups[2 % t.groups.length].fill,
    noteBorderColor: t.groups[2 % t.groups.length].stroke,
    noteTextColor: t.text,
    activationBkgColor: t.groups[0].fill,
    activationBorderColor: t.groups[0].stroke,
    sequenceNumberColor: t.bg,
    attributeBackgroundColorOdd: t.nodeFill,
    attributeBackgroundColorEven: t.dark ? '#1c1c20' : '#f7f7f8',
    darkMode: t.dark,
  };
}
