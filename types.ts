
export interface TranscriptionSegment {
  id: string;
  speaker: string;
  speakerColor: string;
  text: string;
  timestamp: number;
}

export enum PipelineStep {
  IDLE = 'IDLE',
  NEURAL_CAPTURE = 'NEURAL_CAPTURE',
  WORD_SEGMENTATION = 'WORD_SEGMENTATION',
  GRAMMAR_CORRECTION = 'GRAMMAR_CORRECTION',
  CONTEXTUAL_VALIDATION = 'CONTEXTUAL_VALIDATION',
  FINALIZING = 'FINALIZING'
}

export interface Slide {
  title: string;
  content: string;
  bulletPoints: string[];
  imagePrompt: string;
  generatedImageUrl?: string;
}

export interface Presentation {
  topic: string;
  slides: Slide[];
}

export type AppView = 'transcript' | 'image' | 'video' | 'presentation' | 'archive' | 'pr-writer' | 'proposal-writer';

export interface PressRelease {
  headline: string;
  subheadline: string;
  dateline: string;
  body: string;
  boilerplate: string;
  contactInfo: string;
}

export interface ProjectProposal {
  title: string;
  clientName: string;
  executiveSummary: string;
  background: string;
  objectives: string[];
  methodology: string;
  timeline: string;
  budget: string;
}
