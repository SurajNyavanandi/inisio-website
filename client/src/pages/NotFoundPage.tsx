import React from 'react';
import { Compass, ArrowLeft, Calculator } from 'lucide-react';

interface NotFoundPageProps {
  onNavigateHome: () => void;
  onOpenAssessment: () => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({
  onNavigateHome,
  onOpenAssessment,
}) => {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 bg-slate-50/40 font-inter">
      <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 text-center shadow-sm space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center mx-auto">
          <Compass className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-700">
            Error 404 · Page Not Found
          </p>
          <h1 className="font-manrope text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            We couldn&apos;t find that page
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            The link may be outdated or the page may have moved. Return to the home page or start a free greenfield project assessment.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onNavigateHome}
            className="w-full sm:w-auto px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
          <button
            type="button"
            onClick={onOpenAssessment}
            className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Calculator className="w-4 h-4" />
            <span>Start Free Assessment</span>
          </button>
        </div>
      </div>
    </div>
  );
};
