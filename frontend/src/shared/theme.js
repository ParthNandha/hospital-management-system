/** Clean, professional light theme shared by every panel. */
export const theme = {
  token: {
    colorPrimary: '#0e9f9a',
    colorInfo: '#2563eb',
    colorSuccess: '#16a34a',
    colorWarning: '#d97706',
    colorError: '#dc2626',
    colorBgLayout: '#f4f7fb',
    colorBorderSecondary: '#e8edf3',
    borderRadius: 8,
    fontFamily: "'Inter', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    fontSize: 14,
  },
  components: {
    Layout: { siderBg: '#ffffff', headerBg: '#ffffff', bodyBg: '#f4f7fb' },
    Menu: { itemSelectedBg: '#e6f6f5', itemSelectedColor: '#0b7f7b', itemBorderRadius: 8 },
    Table: { headerBg: '#f8fafc', headerColor: '#475569', rowHoverBg: '#f6fbfb' },
    Card: { headerFontSize: 15 },
  },
};
