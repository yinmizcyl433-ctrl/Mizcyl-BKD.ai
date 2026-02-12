
import React from 'react';
import { PipelineStep } from '../types';

interface PipelineVisualizerProps {
  currentStep: PipelineStep;
}

const steps = [
  { id: PipelineStep.NEURAL_CAPTURE, label: 'Neural Capture' },
  { id: PipelineStep.WORD_SEGMENTATION, label: 'KWS (Segmentation)' },
  { id: PipelineStep.GRAMMAR_CORRECTION, label: 'Grammar Correction' },
  { id: PipelineStep.CONTEXTUAL_VALIDATION, label: 'Contextual Corpus' },
];

export const PipelineVisualizer: React.FC<PipelineVisualizerProps> = ({ currentStep }) => {
  const getStepIndex = (step: PipelineStep) => {
    const idx = steps.findIndex(s => s.id === step);
    return idx === -1 ? (step === PipelineStep.FINALIZING ? 4 : 0) : idx;
  };

  const currentIndex = getStepIndex(currentStep);

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
      <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-4">Linguistic Pipeline Status</h3>
      <div className="space-y-4">
        {steps.map((step, index) => {
          const isActive = index === currentIndex;
          const isCompleted = index < currentIndex;
          
          return (
            <div key={step.id} className="flex items-center gap-4">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                isActive ? 'bg-indigo-600 text-white animate-pulse' : 
                isCompleted ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'
              }`}>
                {isCompleted ? '✓' : index + 1}
              </div>
              <div className="flex-1">
                <p className={`text-sm font-medium ${isActive ? 'text-indigo-600' : isCompleted ? 'text-slate-700' : 'text-slate-400'}`}>
                  {step.label}
                </p>
                {isActive && (
                  <div className="w-full bg-slate-100 h-1 mt-2 rounded-full overflow-hidden">
                    <div className="bg-indigo-600 h-full animate-[progress_2s_ease-in-out_infinite]" style={{ width: '40%' }}></div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
