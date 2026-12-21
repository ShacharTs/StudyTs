// Gallery templates for the Equation ribbon's Structures dropdowns, per
// MATH_TEMPLATE_GALLERY_SPEC_PART2. Templates with empty arguments use the
// SLOT token. The gallery previews SLOT as a dotted box and the insert path
// swaps it for \square, which stays visible until the mathlive editor makes
// slots editable (RD-5.15 Part 2). "Common" sections have no SLOT at all.

const SLOT = 'SLOT';
const SLOT_PATTERN = /\bSLOT\b/g;
const DEFAULT_COLUMNS = 4;

export interface EquationTemplate {
  /** Also the i18n key under canvasBlocks.ribbon.equation.templates. */
  id: string;
  /** LaTeX inserted into the formula, with SLOT for each empty argument. */
  latex: string;
  /** Rendered in the tile. Equal to latex: the tile draws the same shape. */
  previewLatex: string;
}

export interface TemplateSection {
  /** Also the i18n key under canvasBlocks.ribbon.equation.templateSections. */
  id: string;
  /** Grid column count for this section's tiles, as the spec gives it. */
  columns: number;
  templates: readonly EquationTemplate[];
}

function tpl(id: string, latex: string): EquationTemplate {
  return { id, latex, previewLatex: latex };
}

function sec(id: string, templates: readonly EquationTemplate[], columns = DEFAULT_COLUMNS): TemplateSection {
  return { id, columns, templates };
}

/**
 * Inserts the template with each SLOT as \square. Pure so the insert path and
 * its test share one rule.
 */
export function toInsertLatex(template: EquationTemplate): string {
  return template.latex.replace(SLOT_PATTERN, '\\placeholder{}').trim();
}

// A rows x cols grid of cells in the given LaTeX environment.
function grid(env: string, rows: number, cols: number, cell: (row: number, col: number) => string = () => SLOT): string {
  const lines: string[] = [];
  for (let r = 0; r < rows; r += 1) {
    const cells: string[] = [];
    for (let c = 0; c < cols; c += 1) cells.push(cell(r, c));
    lines.push(cells.join(' & '));
  }
  return `\\begin{${env}} ${lines.join(' \\\\ ')} \\end{${env}}`;
}

// The five placements of one large operator, keyed by the id prefix.
function placements(prefix: string, op: string): EquationTemplate[] {
  return [
    tpl(`${prefix}Operand`, `${op} SLOT`),
    tpl(`${prefix}Under`, `\\displaystyle ${op}_{SLOT} SLOT`),
    tpl(`${prefix}UpperLower`, `\\displaystyle ${op}^{SLOT}_{SLOT} SLOT`),
    tpl(`${prefix}Inline`, `\\textstyle ${op}_{SLOT} SLOT`),
    tpl(`${prefix}InlineLimits`, `\\textstyle ${op}^{SLOT}_{SLOT} SLOT`),
  ];
}

const MATRIX_BRACKETS = [
  { suffix: 'Paren', env: 'pmatrix' },
  { suffix: 'Square', env: 'bmatrix' },
  { suffix: 'Determinant', env: 'vmatrix' },
  { suffix: 'Norm', env: 'Vmatrix' },
] as const;

const r = String.raw;

export const TEMPLATE_GALLERIES: Readonly<Record<string, readonly TemplateSection[]>> = {
  fraction: [
    sec('fraction', [
      tpl('fractionStacked', r`\frac{SLOT}{SLOT}`),
      tpl('fractionSkewed', r`{}^{SLOT}\!/\!{}_{SLOT}`),
      tpl('fractionLinear', r`SLOT/SLOT`),
      tpl('fractionSmall', r`\tfrac{SLOT}{SLOT}`),
    ]),
    sec('commonFraction', [
      tpl('commonDydx', r`\frac{dy}{dx}`),
      tpl('commonDeltaYDeltaX', r`\frac{\Delta y}{\Delta x}`),
      tpl('commonPartialYX', r`\frac{\partial y}{\partial x}`),
      tpl('commonLowerDeltaYX', r`\frac{\delta y}{\delta x}`),
      tpl('commonPiOver2', r`\frac{\pi}{2}`),
    ]),
  ],
  script: [
    sec('scripts', [
      tpl('scriptSuperscript', r`{SLOT}^{SLOT}`),
      tpl('scriptSubscript', r`{SLOT}_{SLOT}`),
      tpl('scriptSubSuperscript', r`{SLOT}_{SLOT}^{SLOT}`),
      tpl('scriptPreSubSuper', r`{}_{SLOT}^{SLOT}SLOT`),
    ]),
    sec('commonScripts', [
      tpl('commonPowerTower', r`x^{y^{2}}`),
      tpl('commonExpPhase', r`e^{-i\omega t}`),
      tpl('commonSquare', r`x^{2}`),
      tpl('commonNuclear', r`{}_{1}^{n}\mathrm{Y}`),
    ]),
  ],
  radical: [
    sec('radicals', [
      tpl('radicalSquare', r`\sqrt{SLOT}`),
      tpl('radicalDegree', r`\sqrt[SLOT]{SLOT}`),
      tpl('radicalSquareDegree2', r`\sqrt[2]{SLOT}`),
      tpl('radicalCube', r`\sqrt[3]{SLOT}`),
    ]),
    sec('commonRadicals', [
      tpl('commonQuadratic', r`x=\frac{-b\pm\sqrt{b^{2}-4ac}}{2a}`),
      tpl('commonHypotenuse', r`\sqrt{a^{2}+b^{2}}`),
    ]),
  ],
  integral: [
    sec('integralSingle', [
      tpl('integralIndefinite', r`\int SLOT\,d\!SLOT`),
      tpl('integralDefinite', r`\int_{SLOT}^{SLOT} SLOT\,d\!SLOT`),
    ]),
    sec('integralMultiple', [
      tpl('integralDouble', r`\iint SLOT\,d\!SLOT`),
      tpl('integralTriple', r`\iiint SLOT\,d\!SLOT`),
      tpl('integralContour', r`\oint SLOT\,d\!SLOT`),
    ]),
  ],
  largeOperator: [
    sec('summations', placements('sum', r`\sum`), 5),
    sec('productsCoproducts', [...placements('prod', r`\prod`), ...placements('coprod', r`\coprod`)], 5),
    sec('unionsIntersections', [...placements('union', r`\bigcup`), ...placements('inter', r`\bigcap`)], 5),
    sec('otherLargeOperators', [...placements('bigOr', r`\bigvee`), ...placements('bigAnd', r`\bigwedge`)], 5),
    sec('commonLargeOperators', [
      tpl('commonBinomialSum', r`\sum_{k=0}^{n}\binom{n}{k}`),
      tpl('commonIndexedSum', r`\sum_{i=0}^{n} x_{i}`),
      tpl('commonDoubleSum', r`\sum_{0\le i\le m}\sum_{0<j<n} P(i,j)`),
      tpl('commonIndexedProduct', r`\prod_{k=1}^{n} A_{k}`),
      tpl('commonUnionIntersection', r`\bigcup_{n=1}^{m}\left(X_{n}\cap Y_{n}\right)`),
    ]),
  ],
  bracket: [
    sec('brackets', [
      tpl('bracketParentheses', r`\left(SLOT\right)`),
      tpl('bracketSquare', r`\left[SLOT\right]`),
      tpl('bracketBraces', r`\left\{SLOT\right\}`),
      tpl('bracketAngle', r`\left\langle SLOT\right\rangle`),
      tpl('bracketFloor', r`\left\lfloor SLOT\right\rfloor`),
      tpl('bracketCeiling', r`\left\lceil SLOT\right\rceil`),
      tpl('bracketAbsolute', r`\left|SLOT\right|`),
      tpl('bracketNorm', r`\left\|SLOT\right\|`),
      tpl('bracketIntervalClosedOpen', r`\left[SLOT\right[`),
      tpl('bracketIntervalOpenClosed', r`\left]SLOT\right]`),
      tpl('bracketIntervalOpen', r`\left]SLOT\right[`),
      tpl('bracketIntervalClosed', r`\left[SLOT\right]`),
    ]),
    sec('bracketsSeparators', [
      tpl('bracketPipe', r`\left(SLOT\mid SLOT\right)`),
      tpl('bracketBracesPipe', r`\left\{SLOT\mid SLOT\right\}`),
      tpl('bracketAnglePipe', r`\left\langle SLOT\mid SLOT\right\rangle`),
      tpl('bracketAngleDoublePipe', r`\left\langle SLOT\mid SLOT\mid SLOT\right\rangle`),
    ]),
    sec('singleBrackets', [
      tpl('openParen', r`\left(SLOT\right.`),
      tpl('openSquare', r`\left[SLOT\right.`),
      tpl('openBrace', r`\left\{SLOT\right.`),
      tpl('openAngle', r`\left\langle SLOT\right.`),
      tpl('openFloor', r`\left\lfloor SLOT\right.`),
      tpl('openCeiling', r`\left\lceil SLOT\right.`),
      tpl('openBar', r`\left|SLOT\right.`),
      tpl('openNorm', r`\left\|SLOT\right.`),
      tpl('closeParen', r`\left.SLOT\right)`),
      tpl('closeSquare', r`\left.SLOT\right]`),
      tpl('closeBrace', r`\left.SLOT\right\}`),
      tpl('closeAngle', r`\left.SLOT\right\rangle`),
      tpl('closeFloor', r`\left.SLOT\right\rfloor`),
      tpl('closeCeiling', r`\left.SLOT\right\rceil`),
      tpl('closeBar', r`\left.SLOT\right|`),
      tpl('closeNorm', r`\left.SLOT\right\|`),
    ]),
    sec('casesStacks', [
      tpl('stackBraceTwo', r`\left\{\begin{array}{l}SLOT\\SLOT\end{array}\right.`),
      tpl('stackBraceThree', r`\left\{\begin{array}{l}SLOT\\SLOT\\SLOT\end{array}\right.`),
      tpl('stackTwoTier', r`\begin{array}{c}SLOT\\SLOT\end{array}`),
      tpl('stackBinomial', r`\binom{SLOT}{SLOT}`),
    ]),
    sec('commonBrackets', [
      tpl('commonPiecewise', r`f(x)=\begin{cases}-x & x<0\\ x & x\ge 0\end{cases}`),
      tpl('commonCombination', r`\binom{n}{k}`),
      tpl('commonBraKet', r`\left\langle \begin{array}{c} m \\ k \end{array}\right\rangle`),
    ]),
  ],
  function: [
    sec('functionTrig', [
      tpl('functionSin', r`\sin SLOT`),
      tpl('functionCos', r`\cos SLOT`),
      tpl('functionTan', r`\tan SLOT`),
      tpl('functionCsc', r`\csc SLOT`),
      tpl('functionSec', r`\sec SLOT`),
      tpl('functionCot', r`\cot SLOT`),
    ], 3),
    sec('functionInverseTrig', [
      tpl('functionSinInverse', r`\sin^{-1} SLOT`),
      tpl('functionCosInverse', r`\cos^{-1} SLOT`),
      tpl('functionTanInverse', r`\tan^{-1} SLOT`),
      tpl('functionCscInverse', r`\csc^{-1} SLOT`),
      tpl('functionSecInverse', r`\sec^{-1} SLOT`),
      tpl('functionCotInverse', r`\cot^{-1} SLOT`),
    ], 3),
    sec('functionHyperbolic', [
      tpl('functionSinh', r`\sinh SLOT`),
      tpl('functionCosh', r`\cosh SLOT`),
      tpl('functionTanh', r`\tanh SLOT`),
      tpl('functionCsch', r`\operatorname{csch} SLOT`),
      tpl('functionSech', r`\operatorname{sech} SLOT`),
      tpl('functionCoth', r`\coth SLOT`),
    ], 3),
    sec('functionInverseHyperbolic', [
      tpl('functionSinhInverse', r`\sinh^{-1} SLOT`),
      tpl('functionCoshInverse', r`\cosh^{-1} SLOT`),
      tpl('functionTanhInverse', r`\tanh^{-1} SLOT`),
      tpl('functionCschInverse', r`\operatorname{csch}^{-1} SLOT`),
      tpl('functionSechInverse', r`\operatorname{sech}^{-1} SLOT`),
      tpl('functionCothInverse', r`\coth^{-1} SLOT`),
    ], 3),
  ],
  accent: [
    sec('accents', [
      tpl('accentDot', r`\dot{SLOT}`),
      tpl('accentDoubleDot', r`\ddot{SLOT}`),
      tpl('accentTripleDot', r`\dddot{SLOT}`),
      tpl('accentHat', r`\hat{SLOT}`),
      tpl('accentCheck', r`\check{SLOT}`),
      tpl('accentAcute', r`\acute{SLOT}`),
      tpl('accentGrave', r`\grave{SLOT}`),
      tpl('accentBreve', r`\breve{SLOT}`),
      tpl('accentTilde', r`\tilde{SLOT}`),
      tpl('accentMacron', r`\bar{SLOT}`),
      tpl('accentDoubleOverline', r`\overline{\overline{SLOT}}`),
      tpl('accentOverbrace', r`\overbrace{SLOT}`),
      tpl('accentUnderbrace', r`\underbrace{SLOT}`),
      tpl('accentLeftArrowAbove', r`\overleftarrow{SLOT}`),
      tpl('accentVector', r`\vec{SLOT}`),
      tpl('accentLeftRightArrow', r`\overleftrightarrow{SLOT}`),
      tpl('accentUnderline', r`\underline{SLOT}`),
    ]),
    sec('boxedFormulas', [
      tpl('accentBoxed', r`\boxed{SLOT}`),
      tpl('accentBoxedPythagoras', r`\boxed{a^{2}=b^{2}+c^{2}}`),
    ]),
    sec('overbarsUnderbars', [
      tpl('accentOverbar', r`\overline{SLOT}`),
      tpl('accentUnderbar', r`\underline{SLOT}`),
    ]),
    sec('commonAccents', [
      tpl('commonComplementBar', r`\bar{A}`),
      tpl('commonSegmentOverline', r`\overline{ABC}`),
      tpl('commonXorOverline', r`\overline{x \oplus y}`),
    ]),
  ],
  limitLog: [
    sec('limitFunctions', [
      tpl('logBaseOperand', r`\log_{SLOT} SLOT`),
      tpl('logOperand', r`\log SLOT`),
      tpl('limitUnderslung', r`\lim_{SLOT} SLOT`),
      tpl('minCondition', r`\min_{SLOT} SLOT`),
      tpl('maxCondition', r`\max_{SLOT} SLOT`),
      tpl('lnOperand', r`\ln SLOT`),
    ], 3),
    sec('commonFunctions', [
      tpl('commonEulerLimit', r`\lim_{n \to \infty}\left(1+\frac{1}{n}\right)^{n}`),
      tpl('commonConstrainedMax', r`\max_{0 \le x \le 1} x e^{-x^{2}}`),
    ]),
  ],
  operator: [
    sec('basicOperators', [
      tpl('operatorDefine', r`:=`),
      tpl('operatorEqualEqual', r`==`),
      tpl('operatorPlusEqual', r`+=`),
      tpl('operatorMinusEqual', r`-=`),
      tpl('operatorEqualsDef', r`\overset{\text{def}}{=}`),
      tpl('operatorEqualsM', r`\overset{m}{=}`),
      tpl('operatorEqualsDelta', r`\overset{\Delta}{=}`),
    ]),
    sec('operatorStructures', [
      tpl('arrowLeftBelow', r`\underleftarrow{SLOT}`),
      tpl('arrowRightBelow', r`\underrightarrow{SLOT}`),
      tpl('arrowLeftAbove', r`\overleftarrow{SLOT}`),
      tpl('arrowRightAbove', r`\overrightarrow{SLOT}`),
      tpl('doubleArrowLeftBelow', r`\underset{SLOT}{\Leftarrow}`),
      tpl('doubleArrowRightBelow', r`\underset{SLOT}{\Rightarrow}`),
      tpl('doubleArrowLeftAbove', r`\overset{SLOT}{\Leftarrow}`),
      tpl('doubleArrowRightAbove', r`\overset{SLOT}{\Rightarrow}`),
      tpl('doubleArrowBothBelow', r`\underset{SLOT}{\Leftrightarrow}`),
      tpl('doubleArrowBothAbove', r`\overset{SLOT}{\Leftrightarrow}`),
      tpl('harpoonOverUnder', r`\overset{SLOT}{\underset{SLOT}{\rightleftharpoons}}`),
    ]),
    sec('commonOperatorStructures', [
      tpl('commonYields', r`\overset{\text{yields}}{\rightarrow}`),
      tpl('commonDeltaArrow', r`\overset{\Delta}{\rightarrow}`),
    ]),
  ],
  matrix: [
    sec('emptyMatrices', [
      tpl('emptyRow2', grid('matrix', 1, 2)),
      tpl('emptyColumn2', grid('matrix', 2, 1)),
      tpl('emptyRow3', grid('matrix', 1, 3)),
      tpl('emptyColumn3', grid('matrix', 3, 1)),
      tpl('empty2x2', grid('matrix', 2, 2)),
      tpl('empty2x3', grid('matrix', 2, 3)),
      tpl('empty3x2', grid('matrix', 3, 2)),
      tpl('empty3x3', grid('matrix', 3, 3)),
    ]),
    sec('matrixDots', [
      tpl('dotsBaseline', grid('matrix', 1, 3, (_, c) => (c === 1 ? r`\cdots` : SLOT))),
      tpl('dotsCentre', grid('matrix', 3, 3, (row, col) => (row === 1 && col === 1 ? r`\cdots` : SLOT))),
      tpl('dotsVertical', grid('matrix', 3, 1, (row) => (row === 1 ? r`\vdots` : SLOT))),
      tpl('dotsDiagonal', grid('matrix', 3, 3, (row, col) => {
        if (row === col) return r`\ddots`;
        return SLOT;
      })),
    ]),
    sec('identityMatrices', [
      tpl('identity2Full', grid('pmatrix', 2, 2, (row, col) => (row === col ? '1' : '0'))),
      tpl('identity2Sparse', grid('pmatrix', 2, 2, (row, col) => (row === col ? '1' : ''))),
      tpl('identity3Full', grid('pmatrix', 3, 3, (row, col) => (row === col ? '1' : '0'))),
      tpl('identity3Sparse', grid('pmatrix', 3, 3, (row, col) => (row === col ? '1' : ''))),
    ]),
    sec('matrixBrackets', MATRIX_BRACKETS.map(({ suffix, env }) => tpl(`matrix2x2${suffix}`, grid(env, 2, 2)))),
    sec('sparseMatrices', [
      tpl('sparseParen3', grid('pmatrix', 3, 3, (row, col) => {
        if (row === 1 && col === 1) return r`\ddots`;
        if (row === 1) return r`\cdots`;
        if (col === 1) return r`\vdots`;
        return SLOT;
      })),
      tpl('sparseSquare3', grid('bmatrix', 3, 3, (row, col) => {
        if (row === 1 && col === 1) return r`\ddots`;
        if (row === 1) return r`\cdots`;
        if (col === 1) return r`\vdots`;
        return SLOT;
      })),
    ]),
  ],
};

// Each SLOT becomes a KaTeX \htmlClass span, so the box is real DOM that CSS can
// style and survives any later math layout. \htmlClass is off by default in KaTeX,
// so trust is granted for that one command and that one class only. The
// templates are static data in this repo, so no user text reaches this renderer.
const SLOT_CLASS = 'eq-slot';

export function trustSlotClass(context: { command: string; class?: string }): boolean {
  return context.command === '\\htmlClass' && context.class === SLOT_CLASS;
}

// A thin space keeps the span non-empty; the CSS box sets the real size.
export function toPreviewLatex(latex: string): string {
  return latex.replace(SLOT_PATTERN, `\\htmlClass{${SLOT_CLASS}}{\\,}`);
}
