/**
 * Base data structures and visual state definitions for the platform.
 * Composes segregated domain interfaces for step narration, graphs, and domain execution states.
 * All types strictly adhere to Pure TypeScript "Code-as-Data".
 */

export * from './graphTypes';

import type { GraphExecutionState } from './graphTypes';
import type { LocalizedValue } from '../../i18n/localizedValue';

/**
 * Segregated interfaces for step narration, concepts, and explanations.
 * Isolates user-facing step narration from internal algorithm execution state.
 */


export interface VizStepNarration {
  title?: string | LocalizedValue;
  whatChanged: string | LocalizedValue;
  why: string | LocalizedValue;
  concept?: string | LocalizedValue;
}

export type StepNarration = VizStepNarration;

export interface VizStep<S> extends VizStepNarration {
  state: S;
}

/**
 * Segregated domain execution state interfaces for algorithm simulations.
 * Only Turing machines and graphs are left; the LP, pipeline, class-diagram and composable-scene states were archived in 9D.
 */


interface TuringTapeCell {
  char?: string;
  symbol?: string;
  index?: number;
  state?: string;
  highlighted?: boolean;
}

export interface TuringMachineState {
  tape: (string | TuringTapeCell)[];
  headPosition: number;
  currentState: string;
  status: 'running' | 'accepted' | 'rejected' | 'looping';
  stepCount: number;
  cellWidth?: number;
}

export interface TuringExecutionState {
  turingMachine?: TuringMachineState;
}

/**
 * Composite algorithm execution state composed from bounded domain execution interfaces.
 */
export interface VisualizationState extends TuringExecutionState, GraphExecutionState {}
