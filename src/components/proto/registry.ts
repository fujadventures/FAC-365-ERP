import { css as orgCss, html as orgHtml } from './generated/organization';
import { css as eventsCss, html as eventsHtml } from './generated/events';
import { css as marketingCss, html as marketingHtml } from './generated/marketing';
import { css as itCss, html as itHtml } from './generated/it';
import { css as destCss, html as destHtml } from './generated/destination';
import { css as trainingCss, html as trainingHtml } from './generated/training';
import { css as financeCss, html as financeHtml } from './generated/finance';
import { css as projectsCss, html as projectsHtml } from './generated/projects';
import { css as assetsCss, html as assetsHtml } from './generated/assets';
import { css as explorationCss, html as explorationHtml } from './generated/exploration';
import { css as strategyCss, html as strategyHtml } from './generated/strategy';
import { css as hrCss, html as hrHtml } from './generated/hr';
import { css as servicesCss, html as servicesHtml } from './generated/services';
import { css as adminCss, html as adminHtml } from './generated/administration';

export type ProtoModule =
  | 'organization' | 'events' | 'marketing' | 'it' | 'destination' | 'training'
  | 'finance' | 'projects' | 'assets' | 'exploration' | 'strategy' | 'hr' | 'services'
  | 'administration';

/** Dashboards approved for the exact prototype render. */
export const PROTO_DASHBOARDS: Record<ProtoModule, { css: string; html: string; label: string }> = {
  organization: { css: orgCss, html: orgHtml, label: 'Organization overview' },
  events: { css: eventsCss, html: eventsHtml, label: 'Event management' },
  marketing: { css: marketingCss, html: marketingHtml, label: 'Marketing management' },
  it: { css: itCss, html: itHtml, label: 'IT and systems' },
  destination: { css: destCss, html: destHtml, label: 'Destinations' },
  training: { css: trainingCss, html: trainingHtml, label: 'Training' },
  finance: { css: financeCss, html: financeHtml, label: 'Finance and accounts' },
  projects: { css: projectsCss, html: projectsHtml, label: 'Projects' },
  assets: { css: assetsCss, html: assetsHtml, label: 'Assets' },
  exploration: { css: explorationCss, html: explorationHtml, label: 'Exploration' },
  strategy: { css: strategyCss, html: strategyHtml, label: 'Strategy and innovation' },
  hr: { css: hrCss, html: hrHtml, label: 'Human resources' },
  services: { css: servicesCss, html: servicesHtml, label: 'Services' },
  administration: { css: adminCss, html: adminHtml, label: 'Administration' },
};

/** Show the exact prototype dashboards (sample figures) in the department homes.
 *  Set to false to switch back to the live-data dashboards. */
export const USE_PROTO_DASHBOARD = false;
