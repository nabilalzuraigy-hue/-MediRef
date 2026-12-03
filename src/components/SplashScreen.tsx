import React from 'react';
import { MediRefIcon } from './MediRefIcon';

export const SplashScreen: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#00695C] text-white flex flex-col items-center justify-center p-6 text-center select-none">
      <div className="flex flex-col items-center space-y-5">
        <div className="p-2 rounded-3xl bg-white/10 shadow-lg">
          <MediRefIcon size={96} animate />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-white">
            MediRef AR
          </h1>
          <p className="text-base md:text-lg text-teal-100 font-medium">
            المكتبة الطبية الحية
          </p>
        </div>
        <p className="text-xs md:text-sm text-teal-100/90 max-w-md leading-relaxed">
          مرجع سريري بالعربي · بأمانة علمية · مصدر + سنة + تاريخ مراجعة لكل معلومة
        </p>
        <div className="pt-2">
          <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" />
        </div>
      </div>
    </div>
  );
};
