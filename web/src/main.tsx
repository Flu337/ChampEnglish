import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import '@fontsource-variable/nunito/wght.css';
import './style.css';
import App from './App';
import { brand } from '../../shared/course';
document.title=`${brand} · Языковой клуб`;
createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><App/></MotionConfig>);
