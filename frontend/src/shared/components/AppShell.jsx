import { App as AntApp, ConfigProvider } from 'antd';
import enGB from 'antd/locale/en_GB';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../auth';
import { theme } from '../theme';
import '../styles.css';

/** Wraps every panel: light theme, antd App (message/modal/notification), auth, router. */
export default function AppShell({ children }) {
  return (
    <ConfigProvider theme={theme} locale={enGB}>
      <AntApp>
        <AuthProvider>
          <BrowserRouter>{children}</BrowserRouter>
        </AuthProvider>
      </AntApp>
    </ConfigProvider>
  );
}
