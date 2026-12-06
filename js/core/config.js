// Platform config — educationLevels is the ONLY source for stages/grades dropdowns
export const EduFlowConfig = {
  brand: {
    name: 'EduFlow',
    company: 'Habbash Group',
    supportPhone: '01505497845',
    logoUrl: '',
    primaryColor: '#6366f1',
    accentColor: '#a78bfa',
    font: 'Cairo',
    aboutText: '',
    facebook: ''
  },
  support: { phone: '01505497845', wa: '201505497845' },
  educationLevels: {
    'ابتدائي': { grades: [
      'الصف الأول الابتدائي','الصف الثاني الابتدائي','الصف الثالث الابتدائي',
      'الصف الرابع الابتدائي','الصف الخامس الابتدائي','الصف السادس الابتدائي'
    ]},
    'إعدادي': { grades: [
      'الصف الأول الإعدادي','الصف الثاني الإعدادي','الصف الثالث الإعدادي'
    ]},
    'ثانوي': { grades: [
      'الصف الأول الثانوي','الصف الثاني الثانوي','الصف الثالث الثانوي'
    ]}
  }
};