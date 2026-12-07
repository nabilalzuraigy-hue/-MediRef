import type { LabReference } from '../types/medical';

export const FullLabLibrary: {
  all: Record<string, LabReference[]>;
  imaging: Record<string, string>;
  getBloodPressureCategory: (sys: number, dia: number) => string;
  getDiabetesStatus: (hba1c: number, fasting: number) => string;
} = {
  all: {
    'القلب - AHA 2026': [
      {
        name: 'Troponin I / T',
        male: '0 - 0.04',
        female: '0 - 0.04',
        unit: 'ng/mL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'يرتفع بعد 3-6 ساعات من الجلطة - طوارئ إذا مرتفع مع ألم صدر',
      },
      {
        name: 'BNP',
        male: '0 - 100',
        female: '0 - 100',
        unit: 'pg/mL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'فشل قلب',
      },
      {
        name: 'LDL - الضار',
        male: '<100 - مريض قلب <70 - عالي الخطر <55',
        female: '<100',
        unit: 'mg/dL',
        source: 'ACC/AHA 2026',
        lastUpdated: '2026-01-01',
      },
      {
        name: 'HDL - النافع',
        male: '>40',
        female: '>50',
        unit: 'mg/dL',
        source: 'ACC/AHA 2026',
        lastUpdated: '2026-01-01',
      },
      {
        name: 'D-Dimer',
        male: '<0.50',
        female: '<0.50',
        unit: 'mg/L',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'جلطة / انسداد رئوي - يحتاج فحص إضافي',
      },
    ],
    'الباطنة - دم - CBC': [
      {
        name: 'WBC',
        male: '4.5 - 11.0',
        female: '4.5 - 11.0',
        unit: 'x10^3/uL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Hemoglobin',
        male: '13.2 - 16.6',
        female: '11.6 - 15.0',
        unit: 'g/dL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Platelets',
        male: '150 - 450',
        female: '150 - 450',
        unit: 'x10^3/uL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'CRP',
        male: '<10',
        female: '<10',
        unit: 'mg/L',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Ferritin',
        male: '24 - 336',
        female: '11 - 307',
        unit: 'ng/mL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Vitamin D',
        male: '30-100 كافي - 20-29 ناقص - <20 عوز',
        female: '30 - 100',
        unit: 'ng/mL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'لا تأخذ جرعة عالية بدون تحليل',
      },
      {
        name: 'Vitamin B12',
        male: '200 - 900',
        female: '200 - 900',
        unit: 'pg/mL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
    ],
    'الكبد - Liver': [
      {
        name: 'ALT - SGPT',
        male: '7 - 55',
        female: '7 - 45',
        unit: 'U/L',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'AST - SGOT',
        male: '8 - 48',
        female: '8 - 43',
        unit: 'U/L',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Bilirubin Total',
        male: '0.1 - 1.2',
        female: '0.1 - 1.2',
        unit: 'mg/dL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Albumin',
        male: '3.5 - 5.0',
        female: '3.5 - 5.0',
        unit: 'g/dL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Lipase',
        male: '13 - 60',
        female: '13 - 60',
        unit: 'U/L',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'أكثر من 3 أضعاف = احتمال التهاب بنكرياس - طوارئ',
      },
    ],
    'الكلى - KDIGO 2024': [
      {
        name: 'Creatinine',
        male: '0.74 - 1.35',
        female: '0.59 - 1.04',
        unit: 'mg/dL',
        source: 'Mayo 2024 + KDIGO 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'eGFR',
        male: '>=90 طبيعي - 60-89 خفيف - 30-59 متوسط - <30 شديد',
        female: '>=90',
        unit: 'mL/min/1.73 m²',
        source: 'KDIGO 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'uACR',
        male: '<30 طبيعي - 30-300 متوسط - >300 شديد',
        female: '<30',
        unit: 'mg/g',
        source: 'KDIGO 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Potassium',
        male: '3.6 - 5.2',
        female: '3.6 - 5.2',
        unit: 'mEq/L',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'أكثر من 5.5 خطر قلب - طوارئ',
      },
      {
        name: 'Sodium',
        male: '135 - 145',
        female: '135 - 145',
        unit: 'mEq/L',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Calcium',
        male: '8.6 - 10.2',
        female: '8.6 - 10.2',
        unit: 'mg/dL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'Uric Acid',
        male: '3.4 - 7.0',
        female: '2.4 - 6.0',
        unit: 'mg/dL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'نقرس',
      },
    ],
    'السكر - ADA 2026': [
      {
        name: 'HbA1c',
        male: '4.0-5.6 طبيعي - 5.7-6.4 ما قبل - >=6.5 سكري',
        female: '4.0 - 5.6',
        unit: '%',
        source: 'ADA 2026',
        lastUpdated: '2026-01-01',
      },
      {
        name: 'Fasting Glucose',
        male: '70-99 طبيعي - 100-125 ما قبل - >=126 سكري',
        female: '70 - 99',
        unit: 'mg/dL',
        source: 'ADA 2026',
        lastUpdated: '2026-01-01',
      },
      {
        name: 'Random Glucose',
        male: '70-140 - >=200 مع أعراض = سكري',
        female: '70 - 140',
        unit: 'mg/dL',
        source: 'ADA 2026',
        lastUpdated: '2026-01-01',
      },
    ],
    'الغدد - Thyroid': [
      {
        name: 'TSH',
        male: '0.4 - 4.5',
        female: '0.4 - 4.5',
        unit: 'mIU/L',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'مرتفع = خمول - منخفض = نشاط',
      },
      {
        name: 'Free T4',
        male: '0.8 - 1.8',
        female: '0.8 - 1.8',
        unit: 'ng/dL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
    ],
    'العظام - WHO - هشاشة': [
      {
        name: 'Vitamin D - عظام',
        male: '30-100 كافي - <20 عوز',
        female: '30 - 100',
        unit: 'ng/mL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'أهم تحليل للعظام - لا تأخذ جرعة عالية بدون تحليل',
      },
      {
        name: 'PTH - جارات الدرق',
        male: '15 - 65',
        female: '15 - 65',
        unit: 'pg/mL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
      },
      {
        name: 'DEXA - T-Score',
        male: '>=-1.0 طبيعي - (-1.1 إلى -2.4) نقص - <=-2.5 هشاشة',
        female: '>=-1.0',
        unit: 'T-Score',
        source: 'WHO',
        lastUpdated: '2025-11-01',
        note: 'المعيار الذهبي للهشاشة',
      },
      {
        name: 'Anti-CCP',
        male: '<20 سلبي - >=20 إيجابي',
        female: '<20',
        unit: 'U/mL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'أدق من RF للروماتويد - راجع روماتيزم',
      },
    ],
    'الأسنان - ADA': [
      {
        name: 'HbA1c - سكر واللثة',
        male: '4.0-5.6 طبيعي - >=6.5 سكري',
        female: '4.0 - 5.6',
        unit: '%',
        source: 'ADA 2026',
        lastUpdated: '2026-01-01',
        note: 'السكري يزيد التهاب اللثة',
      },
      {
        name: 'WBC - خراج',
        male: '4.5 - 11.0',
        female: '4.5 - 11.0',
        unit: 'x10^3/uL',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'مرتفع = احتمال خراج - راجع الطبيب',
      },
      {
        name: 'PT / INR - قبل خلع',
        male: 'INR 0.8-1.1 - وارفارين 2-3',
        female: '0.8 - 1.1',
        unit: 'INR',
        source: 'Mayo 2024',
        lastUpdated: '2025-12-01',
        note: 'مهم قبل خلع - لا توقف وارفارين من نفسك',
      },
    ],
    'العلامات الحيوية - AHA 2026': [
      {
        name: 'Blood Pressure - ضغط',
        male: '<120/80 طبيعي - 120-129/<80 مرتفع - 130/80 مرحلة 1 - >=140/90 مرحلة 2',
        female: '<120/80',
        unit: 'mmHg',
        source: '2025 AHA/ACC',
        lastUpdated: '2025-11-01',
      },
      {
        name: 'Heart Rate - نبض',
        male: '60 - 100',
        female: '60 - 100',
        unit: 'bpm',
        source: 'AHA 2026',
        lastUpdated: '2026-01-01',
      },
      {
        name: 'SpO2 - أكسجين',
        male: '95 - 100',
        female: '95 - 100',
        unit: '%',
        source: 'GOLD 2026',
        lastUpdated: '2026-01-01',
        note: 'أقل من 90 = نقص أكسجين - طوارئ',
      },
      {
        name: 'BMI',
        male: '<18.5 نقص وزن - 18.5-24.9 طبيعي - 25-29.9 زيادة - >=30 سمنة',
        female: '18.5 - 24.9',
        unit: 'kg/m2',
        source: 'WHO + AHA CKM 2026',
        lastUpdated: '2026-01-01',
      },
    ],
  },

  imaging: {
    'X-Ray صدر': 'طبيعي: رئتين واضحتين. غير طبيعي: التهاب، سوائل، كسر - ACR 2024 - مرجعي فقط',
    'DEXA - هشاشة': 'طبيعي: >=-1.0. نقص: بين -1.0 و -2.5. هشاشة: <=-2.5 - WHO - مرجعي فقط',
    'MRI - ركبة / عمود': 'طبيعي: لا تمزق. غير طبيعي: تمزق غضروف، انزلاق - ACR 2024 - مرجعي فقط',
    'CT - رأس': 'طبيعي: لا نزيف. طوارئ: نزيف، جلطة - ACR 2024 - التقرير الرسمي للطبيب المختص فقط',
    'بانوراما أسنان': 'طبيعي: لا تسوس عميق، لا خراج. غير طبيعي: تسوس، خراج، ضرس عقل مدفون - ADA 2024 - مرجعي فقط',
    'CBCT - أسنان ثلاثي': 'طبيعي: عظم سليم. غير طبيعي: خراج كبير، ضرس قريب من العصب - ADA / ACR - مرجعي فقط',
    'ECG - تخطيط قلب': 'طبيعي: 60-100، نظم جيبي. غير طبيعي: رجفان، جلطة ST مرتفع - AHA 2026 - طوارئ إذا ألم صدر',
    'Spirometry - رئة': 'طبيعي: FEV1/FVC >=0.70. انسداد: <0.70 - GOLD 2026 - ربو: GINA 2026',
  },

  getBloodPressureCategory(sys: number, dia: number): string {
    if (sys <= 0 || dia <= 0) return 'أدخل قيم الضغط الانقباضي والانبساطي';
    if (sys > 180 || dia > 120) {
      return 'ارتفاع حاد شديد (>180/120) - تقييم طوارئ فوري';
    }
    if (sys >= 140 || dia >= 90) return 'مرحلة 2 - >=140/90 (2025 AHA/ACC)';
    if (sys >= 130 || dia >= 80) {
      return 'مرحلة 1 - 130-139 أو 80-89 (2025 AHA/ACC)';
    }
    if (sys >= 120 && sys <= 129 && dia < 80) return 'مرتفع - Elevated (120-129/<80)';
    if (sys < 120 && dia < 80) return 'طبيعي - <120/80 (2025 AHA/ACC)';
    return 'غير محدد - راجع الطبيب';
  },

  getDiabetesStatus(hba1c: number, fasting: number): string {
    if (hba1c <= 0 && fasting <= 0) return 'أدخل HbA1c أو السكر الصائم';
    if (fasting > 0 && fasting < 70) {
      return 'انخفاض سكر الدم (<70 mg/dL) - راجع الطبيب أو الطوارئ فوراً عند وجود أعراض';
    }
    if (hba1c >= 6.5 || fasting >= 126) {
      return 'احتمال سكري - ADA 2026 - راجع الطبيب للتأكيد، لا تشخص من رقم واحد';
    }
    if ((hba1c >= 5.7 && hba1c < 6.5) || (fasting >= 100 && fasting < 126)) {
      return 'ما قبل سكري - ADA 2026';
    }
    return 'طبيعي - ADA 2026';
  },
};

export const IMAGE_TYPES = [
  'تحليل دم - Lab',
  'أشعة X-Ray - صدر / عظام',
  'أشعة CT - مقطعية',
  'رنين MRI',
  'سونار Ultrasound',
  'روشتة / تقرير طبي',
  'تخطيط قلب ECG',
  'إيكو قلب Echo',
  'أشعة عظام X-Ray - كسر',
  'DEXA - هشاشة',
  'MRI - ركبة / عمود / كتف',
  'أشعة أسنان - بانوراما',
  'أشعة أسنان - CBCT',
  'صورة أسنان / لثة',
];
