import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { applyFavicon, applyInstalledAppName } from '../lib/siteSettings';
import PasswordInput from '../shared/PasswordInput';
import ImageFocalModal from '../shared/ImageFocalModal';
import { getImageFocalInfo } from '../lib/imageFocalPoint';
import SuperAdminSiteEditor from './SuperAdminSiteEditor';
import SuperAdminDigiAI from './SuperAdminDigiAI';
import '../shared/image-focal.css';
import './super-admin.css';

const dashboardNavigation = [
  {
    id: 'overview',
    label: 'Dashboard',
    mobileLabel: 'Dashboard',
    icon: '▦',
    mobileOrder: 2,
    description: 'A clear overview of your sites, client activity, and next actions.',
  },
  {
    id: 'sites',
    label: 'Connected sites',
    mobileLabel: 'Sites',
    icon: '▤',
    mobileOrder: 0,
    description: 'Find a site, check its status, and manage its content or client access.',
  },
  {
    id: 'requests',
    label: 'Client requests',
    mobileLabel: 'Requests',
    icon: '▧',
    mobileOrder: 1,
    description: 'Review client-submitted changes before they reach a public card.',
  },
  {
    id: 'add-site',
    label: 'Add a site',
    mobileLabel: 'Add site',
    icon: '＋',
    mobileOrder: 3,
    description: 'Create a client site, choose its card design, and set up access.',
  },
  {
    id: 'settings',
    label: 'Settings',
    mobileLabel: 'Settings',
    icon: '⚙',
    mobileOrder: 4,
    description: 'Personalize the dashboard appearance and app branding.',
  },
];
const dashboardPages = Object.fromEntries(
  dashboardNavigation.map(({ id, label }) => [id, label]),
);
const mobileDashboardNavigation = [...dashboardNavigation]
  .sort((a, b) => a.mobileOrder - b.mobileOrder);
const siteFilterOptions = [
  { value: 'all', label: 'All sites' },
  { value: 'needs_attention', label: 'Needs attention' },
  { value: 'live', label: 'Live' },
  { value: 'paused', label: 'Paused' },
  { value: 'requests', label: 'Pending requests' },
  { value: 'draft', label: 'Unpublished drafts' },
  { value: 'unpaid', label: 'Not marked paid' },
  { value: 'unassigned', label: 'No client assigned' },
  { value: 'clients', label: 'Client sites' },
  { value: 'trials', label: 'Prospect trials' },
  { value: 'templates', label: 'Templates' },
];
const siteQuickFilters = [
  { value: 'all', label: 'All' },
  { value: 'needs_attention', label: 'Needs attention' },
  { value: 'requests', label: 'Requests' },
  { value: 'live', label: 'Live' },
  { value: 'trials', label: 'Trials' },
];

const dashboardThemes = [
  { id: 'pitch-black', name: 'Pitch Black', swatch: '#090909' },
  { id: 'warm-beige', name: 'Warm Beige', swatch: '#b48a3b' },
  { id: 'crimson-red', name: 'Crimson Red', swatch: '#e8324b' },
  { id: 'royal-blue', name: 'Royal Blue', swatch: '#1769e0' },
  { id: 'pure-white', name: 'Pure White', swatch: '#ffffff' },
  { id: 'soft-lavender', name: 'Soft Lavender', swatch: '#9672d5' },
  { id: 'emerald-green', name: 'Emerald Green', swatch: '#10a878' },
];

const uiTemplates = [
  { id: 'corporate-wave', name: 'Corporate Wave Executive' },
  { id: 'midnight-monochrome', name: 'Midnight Monochrome' },
  { id: 'soft-neumorphic-ivory', name: 'Soft Neumorphic Ivory' },
  { id: 'dark-modern', name: 'Dark Modern' },
  { id: 'driver-theme', name: 'Driver Theme' },
  { id: 'elegance', name: 'Elegance' },
  { id: 'scrapboard-buyer', name: 'Scrapboard' },
  { id: 'luna', name: 'Luna' },
];
const reservedSiteIds = new Set([
  'aljon',
  'admin',
  'digipen',
  'edit-request',
  'main',
  'remo',
  'shop',
  'soft-neumorphic-ivory',
  'superadmin',
  'driver-theme',
  'elegance',
  'luna',
  ...Array.from({ length: 10 }, (_, index) => `d${index + 1}`),
]);
const protectedClientSiteIds = new Set(['rgsupply', 'drivehub', 'main', 'aljon-contacts']);

function getPublicSiteUrl(baseUrl, siteId, useExactUrl = false) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/') return '';
  if (useExactUrl) {
    if (
      url.hostname.toLowerCase() === 'calling-card.web.app'
      && siteId.trim().toLowerCase() !== 'aljon-contacts'
    ) return '';
    url.search = '';
    url.hash = '';
    return url.toString();
  }
  if (
    (url.hostname === 'rgsupply.web.app' && siteId.toLowerCase() === 'rgsupply')
    || (url.hostname === 'drivehub.web.app' && siteId.toLowerCase() === 'drivehub')
  ) {
    return url.toString();
  }
  url.pathname = `/${encodeURIComponent(siteId)}`;
  url.search = '';
  url.hash = '';
  return url.toString();
}

function getExactUrlHelpText(baseUrl, siteId) {
  try {
    const url = new URL(baseUrl);
    if (url.hostname.toLowerCase() === 'calling-card.web.app') {
      return siteId.trim().toLowerCase() === 'aljon-contacts'
        ? 'This assigns Aljon Contacts to https://calling-card.web.app/ and replaces the current root page.'
        : 'The shared https://calling-card.web.app/ root is reserved for the aljon-contacts site ID.';
    }
  } catch {
    return 'Use an unassigned custom HTTPS domain already connected to this card app. Firebase web.app URLs are supported only for Aljon Contacts at https://calling-card.web.app/.';
  }
  return 'Use an unassigned custom HTTPS domain already connected to this card app. Firebase web.app URLs are supported only for Aljon Contacts at https://calling-card.web.app/.';
}

function getUiTemplateName(templateId) {
  return uiTemplates.find((template) => template.id === templateId)?.name
    || uiTemplates[0].name;
}

function formatAge(timestamp) {
  if (!timestamp) return '';
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60000));
  if (elapsedMinutes < 60) return `${elapsedMinutes}m`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h`;
  return `${Math.floor(elapsedHours / 24)}d`;
}

function getClientAdminUrl(site) {
  try {
    const url = new URL(site.public_url);
    url.pathname = '/admin';
    url.searchParams.set('site_id', site.site_id);
    return url.toString();
  } catch {
    return '';
  }
}

function canDeleteSite(site) {
  const isNumberedTenant = /^(?:d(?:[1-9]|10)|calling-card-d(?:[1-9]|10))$/.test(site.site_id);
  let protectedPublicUrl = false;
  try {
    const publicUrl = new URL(site.public_url);
    const path = publicUrl.pathname.replace(/\/+$/, '').toLowerCase();
    protectedPublicUrl = ['rgsupply.web.app', 'drivehub.web.app', 'remo-contacts.web.app'].includes(publicUrl.hostname.toLowerCase())
      || (publicUrl.hostname.toLowerCase() === 'calling-card.web.app' && path === '')
      || (publicUrl.hostname.toLowerCase() === 'callingcard.web.app' && path === '/remo');
  } catch {
    protectedPublicUrl = false;
  }
  return !protectedClientSiteIds.has(String(site.site_id).toLowerCase())
    && !protectedPublicUrl
    && (!reservedSiteIds.has(site.site_id) || isNumberedTenant);
}

function SuperAdmin() {
  const defaultFaviconRef = useRef(
    typeof document === 'undefined'
      ? '/favicon.ico'
      : document.querySelector('link[rel~="icon"]')?.getAttribute('href') || '/favicon.ico',
  );
  const [dashboardTitle, setDashboardTitle] = useState(() => {
    try {
      return window.localStorage.getItem('superadmin-brand-title') || 'Super Admin';
    } catch {
      return 'Super Admin';
    }
  });
  const [dashboardIcon, setDashboardIcon] = useState(() => {
    try {
      return window.localStorage.getItem('superadmin-brand-icon') || '';
    } catch {
      return '';
    }
  });
  const [dashboardIconFraming, setDashboardIconFraming] = useState('');
  const [brandingError, setBrandingError] = useState('');
  const [brandingNotice, setBrandingNotice] = useState('');
  const [accentTheme, setAccentTheme] = useState(() => {
    try {
      const savedTheme = window.localStorage.getItem('superadmin-dashboard-color');
      return dashboardThemes.some((option) => option.id === savedTheme) ? savedTheme : 'royal-blue';
    } catch {
      return 'royal-blue';
    }
  });
  const [theme, setTheme] = useState(() => {
    try {
      return window.localStorage.getItem('superadmin-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installHelp, setInstallHelp] = useState('');
  const [isInstalled, setIsInstalled] = useState(() => (
    window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  ));
  const [session, setSession] = useState(undefined);
  const [authorized, setAuthorized] = useState(null);
  const [activePage, setActivePage] = useState(() => {
    const page = window.location.hash.slice(1);
    return Object.hasOwn(dashboardPages, page) ? page : 'overview';
  });
  const [sites, setSites] = useState([]);
  const [editingSiteId, setEditingSiteId] = useState('');
  const [editingRequestId, setEditingRequestId] = useState('');
  const [editingRequestSiteId, setEditingRequestSiteId] = useState('');
  const [editingTitleSiteId, setEditingTitleSiteId] = useState('');
  const [editingSiteTitle, setEditingSiteTitle] = useState('');
  const [siteSearch, setSiteSearch] = useState('');
  const [siteFilter, setSiteFilter] = useState('all');
  const [showHostingInfo, setShowHostingInfo] = useState(false);
  const [activityHistoryOpen, setActivityHistoryOpen] = useState(false);
  const [dashboardData, setDashboardData] = useState({ activity: [], requests: [] });
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [credential, setCredential] = useState(null);
  const [assignSite, setAssignSite] = useState(null);
  const [assignEmail, setAssignEmail] = useState('');
  const [assignPassword, setAssignPassword] = useState('');
  const [assignPasswordConfirm, setAssignPasswordConfirm] = useState('');
  const [resetSite, setResetSite] = useState(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState('');
  const [emailSite, setEmailSite] = useState(null);
  const [clientEmail, setClientEmail] = useState('');
  const [replacementPassword, setReplacementPassword] = useState('');
  const [replacementPasswordConfirm, setReplacementPasswordConfirm] = useState('');
  const [form, setForm] = useState({
    site_id: '',
    name: '',
    public_url: 'https://drivehub.web.app',
    client_email: '',
    password: '',
    confirm_password: '',
    is_trial: false,
    trial_days: 7,
    use_exact_url: false,
    ui_template: 'corporate-wave',
  });

  useEffect(() => {
    let savedTitle = '';
    let savedIcon = '';
    try {
      savedTitle = window.localStorage.getItem('superadmin-brand-title') || '';
      savedIcon = window.localStorage.getItem('superadmin-brand-icon') || '';
    } catch (brandingStorageError) {
      console.warn('Unable to load Super Admin website settings:', brandingStorageError);
    }

    document.title = savedTitle.trim() || 'Super Admin';
    applyInstalledAppName(savedTitle || 'Super Admin');
    applyFavicon(savedIcon);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('superadmin-theme', theme);
    } catch (themeError) {
      console.warn('Unable to save super-admin theme preference:', themeError);
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem('superadmin-dashboard-color', accentTheme);
    } catch (themeError) {
      console.warn('Unable to save super-admin color theme preference:', themeError);
    }
  }, [accentTheme]);

  useEffect(() => {
    if (window.deferredInstallPrompt) setInstallPrompt(window.deferredInstallPrompt);

    const handleInstallAvailable = (event) => {
      event.preventDefault();
      window.deferredInstallPrompt = event;
      setInstallPrompt(event);
    };
    const handleAppInstalled = () => {
      window.deferredInstallPrompt = null;
      setInstallPrompt(null);
      setIsInstalled(true);
      setInstallHelp('Super Admin was installed successfully.');
    };
    const handleInstallReady = () => {
      if (window.deferredInstallPrompt) setInstallPrompt(window.deferredInstallPrompt);
    };

    window.addEventListener('beforeinstallprompt', handleInstallAvailable);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('app-install-ready', handleInstallReady);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallAvailable);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('app-install-ready', handleInstallReady);
    };
  }, []);

  const navigateTo = (page) => {
    if (!Object.hasOwn(dashboardPages, page)) return;
    window.history.pushState(null, '', `#${page}`);
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSitesFilter = (filter) => {
    setSiteSearch('');
    setSiteFilter(filter);
    navigateTo('sites');
  };

  useEffect(() => {
    const syncPageFromLocation = () => {
      const page = window.location.hash.slice(1);
      setActivePage(Object.hasOwn(dashboardPages, page) ? page : 'overview');
    };
    window.addEventListener('popstate', syncPageFromLocation);
    window.addEventListener('hashchange', syncPageFromLocation);
    return () => {
      window.removeEventListener('popstate', syncPageFromLocation);
      window.removeEventListener('hashchange', syncPageFromLocation);
    };
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data?.session || null);
    }).catch((sessionError) => {
      if (!active) return;
      console.error('Unable to load super-admin session:', sessionError);
      setError('Unable to check your sign-in session. Please refresh and try again.');
      setSession(null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) setCredential(null);
  }, [session]);

  useEffect(() => {
    if (!activityHistoryOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setActivityHistoryOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [activityHistoryOpen]);

  const openActivityHistory = () => setActivityHistoryOpen(true);

  const invoke = useCallback(async (body, functionName = 'super-admin-sites') => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw new Error('Unable to check your sign-in session. Please sign in again.');
    if (!sessionData.session) throw new Error('Your session has expired. Please sign in again.');

    if (sessionData.session.expires_at && sessionData.session.expires_at * 1000 <= Date.now() + 60_000) {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError || !refreshed.session) {
        throw new Error('Your session has expired. Please sign in again.');
      }
    }

    let { data, error: functionError } = await supabase.functions.invoke(functionName, { body });
    if (functionError?.context instanceof Response && functionError.context.status === 401) {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (!refreshError && refreshed.session) {
        ({ data, error: functionError } = await supabase.functions.invoke(functionName, { body }));
      }
    }
    if (functionError) {
      let message = functionError.message || 'Super-admin request failed.';
      if (functionError.context instanceof Response) {
        const responseText = await functionError.context.clone().text();
        if (responseText) {
          try {
            const responseBody = JSON.parse(responseText);
            if (typeof responseBody.error === 'string') message = responseBody.error;
          } catch (parseError) {
            console.error('Could not parse super-admin error response:', parseError);
          }
        }
        if (functionError.context.status === 401) {
          message = 'Your sign-in has expired. Please sign out and sign in again.';
        }
      }
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }, []);

  const loadSites = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await invoke({ action: 'list_sites' });
      setSites(data.sites || []);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [invoke]);

  useEffect(() => {
    let active = true;
    setAuthorized(null);
    if (!session) return () => { active = false; };
    supabase.rpc('is_super_admin').then(({ data, error: accessError }) => {
      if (!active) return;
      if (accessError) {
        setError(accessError.message);
        setAuthorized(false);
        return;
      }
      setAuthorized(data === true);
    }).catch((accessError) => {
      if (!active) return;
      console.error('Unable to verify super-admin access:', accessError);
      setError('Unable to verify super-admin access. Please refresh and try again.');
      setAuthorized(false);
    });
    return () => { active = false; };
  }, [session]);

  const loadDashboardData = useCallback(async () => {
    setDashboardLoading(true);
    try {
      const data = await invoke({ action: 'get_dashboard_data' });
      setDashboardData({ activity: data.activity || [], requests: data.requests || [] });
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setDashboardLoading(false);
    }
  }, [invoke]);

  const handleDriveBackup = async () => {
    const backupSites = sites.filter((site) => !site.isTemplate && site.site_id);
    if (backupSites.length === 0) {
      setError('There are no client accounts available to back up.');
      return;
    }

    setBusyAction('drive-backup');
    setError('');
    setNotice('');
    const failures = [];
    let completed = 0;
    let unassignedImageCount = null;

    try {
      for (const site of backupSites) {
        try {
          const result = await invoke(
            { action: 'backup_site', site_id: site.site_id },
            'drive-backup',
          );
          completed += 1;
        } catch (backupError) {
          failures.push(`${site.name || site.site_id}: ${backupError.message}`);
          if (/not configured|authorization failed|missing the drive\.file permission/i.test(backupError.message)) {
            break;
          }
        }
      }

      if (failures.length === 0) {
        const result = await invoke({ action: 'backup_unassigned_images' }, 'drive-backup');
        unassignedImageCount = result.image_count ?? 0;
      }

      if (failures.length) {
        setError(failures[0].includes('not configured')
          ? failures[0]
          : `Backup finished with ${failures.length} account${failures.length === 1 ? '' : 's'} needing attention.`);
      } else {
        setNotice(`Backup completed: ${completed} accounts and ${unassignedImageCount} unassigned images saved to Google Drive.`);
      }
    } catch (backupError) {
      setError(backupError.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleDownloadBackup = async () => {
    setBusyAction('download-backup');
    setError('');
    setNotice('Preparing a ZIP with account data and images. This may take a few minutes.');
    try {
      const backupBlob = await invoke({ action: 'download_backup' }, 'drive-backup');
      if (!(backupBlob instanceof Blob) || backupBlob.size === 0) {
        throw new Error('The backup download was empty. Please try again.');
      }

      const downloadUrl = URL.createObjectURL(backupBlob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `nfc-super-admin-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);
      setNotice('Your backup ZIP is ready. Check your phone’s Downloads.');
    } catch (downloadError) {
      console.error('Unable to download the Super Admin backup:', downloadError);
      setError(downloadError.message || 'Unable to download the backup. Please try again.');
    } finally {
      setBusyAction('');
    }
  };

  useEffect(() => {
    if (authorized) {
      loadSites();
      loadDashboardData();
    }
  }, [authorized, loadSites, loadDashboardData]);

  useEffect(() => {
    if (!authorized) return undefined;
    const refreshDashboard = () => {
      if (document.visibilityState === 'visible') loadDashboardData();
    };
    window.addEventListener('focus', refreshDashboard);
    document.addEventListener('visibilitychange', refreshDashboard);
    return () => {
      window.removeEventListener('focus', refreshDashboard);
      document.removeEventListener('visibilitychange', refreshDashboard);
    };
  }, [authorized, loadDashboardData]);

  const handleCreateSite = async (event) => {
    event.preventDefault();
    if (form.password !== form.confirm_password) {
      setError('The client password entries do not match.');
      return;
    }
    const siteId = form.site_id.trim().toLowerCase();
    if (
      reservedSiteIds.has(siteId)
      || /^(admin|superadmin|edit-request)/.test(siteId)
    ) {
      setError('That site ID is reserved for an existing client or dashboard route. Choose another ID.');
      return;
    }
    const publicUrl = form.is_trial
      ? undefined
      : getPublicSiteUrl(form.public_url, form.site_id, form.use_exact_url);
    if (!form.is_trial && !publicUrl) {
      setError('Enter a valid HTTPS website base URL with no path.');
      return;
    }
    setBusyAction('create');
    setError('');
    setNotice('');
    setCredential(null);
    try {
      const data = await invoke({
        action: 'create_site',
        site_id: form.site_id,
        name: form.name,
        public_url: publicUrl,
        use_exact_url: form.use_exact_url,
        client_email: form.client_email,
        password: form.password,
        is_trial: form.is_trial,
        trial_days: Number(form.trial_days),
        ui_template: form.ui_template,
      });
      setCredential({
        siteId: data.site.site_id,
        email: data.site.client_email,
        password: form.password,
      });
      setNotice(data.site.is_trial
        ? `${form.trial_days}-day preview created. Its new password is temporarily available on its site card.`
        : 'Site and client login created. Its new password is temporarily available on the site card.');
      setForm({
        site_id: '',
        name: '',
        public_url: 'https://drivehub.web.app',
        client_email: '',
        password: '',
        confirm_password: '',
        is_trial: false,
        trial_days: 7,
        use_exact_url: false,
        ui_template: 'corporate-wave',
      });
      await Promise.all([loadSites(), loadDashboardData()]);
      setSiteSearch('');
      setSiteFilter('all');
      navigateTo('sites');
    } catch (createError) {
      setError(createError.message);
    } finally {
      setBusyAction('');
    }
  };

  const runSiteAction = async (site, action, confirmMessage) => {
    let confirmation;
    if (action === 'delete_site') {
      if (!window.confirm(confirmMessage)) return;
      confirmation = window.prompt(`Type "${site.site_id}" to permanently delete this site, its content, uploaded images, tables, and client login.`);
      if (confirmation !== site.site_id) return;
    } else if (confirmMessage && !window.confirm(confirmMessage)) {
      return;
    }
    setBusyAction(`${action}:${site.site_id}`);
    setError('');
    setNotice('');
    setCredential(null);
    try {
      const data = await invoke({
        action,
        site_id: site.site_id,
        confirmation,
        is_active: action === 'set_site_active' ? !site.is_active : undefined,
        trial_days: action === 'extend_trial' ? 7 : undefined,
      });
      if (action === 'delete_site') {
        setNotice(data.cleanup_warning
          ? `${site.name} was deleted. ${data.cleanup_warning}`
          : `${site.name} and its isolated data were permanently deleted.`);
      } else if (action === 'revoke_client') {
        setNotice(`Client access for ${site.name} was revoked.`);
      } else if (action === 'restore_client') {
        setNotice(`Client access for ${site.name} was restored.`);
      } else if (action === 'extend_trial') {
        setNotice(`${site.name}'s preview was extended by 7 days.`);
      } else if (action === 'set_site_active') {
        setNotice(site.is_active
          ? `${site.name} is offline. Public access and client editing are blocked; site data is retained.`
          : `${site.name} is back online.`);
      } else {
        setNotice(`${site.name} is now ${site.is_active ? 'paused' : 'active'}.`);
      }
      await Promise.all([loadSites(), loadDashboardData()]);
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusyAction('');
    }
  };

  const setSitePaymentStatus = async (site, paymentStatus) => {
    setBusyAction(`payment:${site.site_id}`);
    setError('');
    setNotice('');
    try {
      await invoke({ action: 'set_payment_status', site_id: site.site_id, payment_status: paymentStatus });
      const labels = { none: 'No payment follow-up', awaiting_payment: 'Awaiting payment', paid: 'Paid' };
      setNotice(`${site.name} marked: ${labels[paymentStatus]}.`);
      await Promise.all([loadSites(), loadDashboardData()]);
    } catch (paymentError) {
      setError(paymentError.message);
    } finally {
      setBusyAction('');
    }
  };

  const saveSiteTitle = async (event, site) => {
    event.preventDefault();
    const name = editingSiteTitle.trim();
    if (!name || name.length > 120) {
      setError('Enter a card title between 1 and 120 characters.');
      return;
    }
    if (name === site.name) {
      setEditingTitleSiteId('');
      setEditingSiteTitle('');
      return;
    }

    setBusyAction(`rename:${site.site_id}`);
    setError('');
    setNotice('');
    try {
      await invoke({ action: 'rename_site', site_id: site.site_id, name });
      setNotice(`Card title changed to "${name}".`);
      setEditingTitleSiteId('');
      setEditingSiteTitle('');
      await Promise.all([loadSites(), loadDashboardData()]);
    } catch (renameError) {
      setError(renameError.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleAssignClient = async (event) => {
    event.preventDefault();
    if (!assignSite) return;
    if (assignPassword !== assignPasswordConfirm) {
      setError('The client password entries do not match.');
      return;
    }
    setBusyAction(`assign:${assignSite.site_id}`);
    setError('');
    setNotice('');
    setCredential(null);
    try {
      const data = await invoke({
        action: 'assign_client',
        site_id: assignSite.site_id,
        client_email: assignEmail,
        password: assignPassword,
      });
      setCredential({ siteId: assignSite.site_id, email: data.site.client_email, password: assignPassword });
      setNotice('The new client password is temporarily available on this site card.');
      setAssignSite(null);
      setAssignEmail('');
      setAssignPassword('');
      setAssignPasswordConfirm('');
      await Promise.all([loadSites(), loadDashboardData()]);
    } catch (assignError) {
      setError(assignError.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleResetClientPassword = async (event) => {
    event.preventDefault();
    if (!resetSite) return;
    if (resetPassword !== resetPasswordConfirm) {
      setError('The client password entries do not match.');
      return;
    }
    setBusyAction(`reset:${resetSite.site_id}`);
    setError('');
    setNotice('');
    setCredential(null);
    try {
      await invoke({
        action: 'reset_client_password',
        site_id: resetSite.site_id,
        password: resetPassword,
      });
      setCredential({ siteId: resetSite.site_id, email: resetSite.client_email, password: resetPassword });
      setNotice('The new client password is temporarily available on this site card.');
      setResetSite(null);
      setResetPassword('');
      setResetPasswordConfirm('');
      await loadDashboardData();
    } catch (resetError) {
      setError(resetError.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleChangeClientEmail = async (event) => {
    event.preventDefault();
    if (!emailSite) return;
    if (replacementPassword !== replacementPasswordConfirm) {
      setError('The client password entries do not match.');
      return;
    }
    setBusyAction(`email:${emailSite.site_id}`);
    setError('');
    setNotice('');
    setCredential(null);
    try {
      await invoke({
        action: 'replace_client_login',
        site_id: emailSite.site_id,
        client_email: clientEmail,
        password: replacementPassword,
      });
      setCredential({ siteId: emailSite.site_id, email: clientEmail.trim().toLowerCase(), password: replacementPassword });
      setNotice('The new client password is temporarily available on this site card. The previous account and its access to other sites remain unchanged.');
      setEmailSite(null);
      setClientEmail('');
      setReplacementPassword('');
      setReplacementPasswordConfirm('');
      await Promise.all([loadSites(), loadDashboardData()]);
    } catch (emailError) {
      setError(emailError.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setError('');
    setLoginBusy(true);
    const formData = new FormData(event.currentTarget);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: String(formData.get('email') || ''),
        password: String(formData.get('password') || ''),
      });
      if (signInError) throw signInError;
    } catch (signInError) {
      setError(signInError.message || 'Unable to sign in. Please try again.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSignOut = async () => {
    setCredential(null);
    await supabase.auth.signOut();
  };

  const installSuperAdmin = async () => {
    setInstallHelp('');
    if (!installPrompt) {
      setInstallHelp('To install, open your browser menu and choose “Install app” or “Add to Home screen”.');
      return;
    }

    try {
      await installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      window.deferredInstallPrompt = null;
      setInstallPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setInstallHelp('Super Admin was installed successfully.');
      }
    } catch (installError) {
      console.error('Unable to install Super Admin:', installError);
      setInstallHelp('The install prompt could not be opened. Try “Install app” from your browser menu.');
    }
  };

  const saveDashboardBranding = () => {
    setBrandingError('');
    setBrandingNotice('');
    try {
      window.localStorage.setItem('superadmin-brand-title', dashboardTitle);
      if (dashboardIcon) window.localStorage.setItem('superadmin-brand-icon', dashboardIcon);
      else window.localStorage.removeItem('superadmin-brand-icon');

      document.title = dashboardTitle.trim() || 'Super Admin';
      applyInstalledAppName(dashboardTitle || 'Super Admin');
      applyFavicon(dashboardIcon);
      setBrandingNotice('Website settings saved in this browser.');
    } catch (brandingStorageError) {
      console.warn('Unable to save Super Admin website settings:', brandingStorageError);
      setBrandingError('Website settings could not be saved in this browser. Try a smaller icon.');
    }
  };

  const handleDashboardIconUpload = (file) => {
    setBrandingError('');
    setBrandingNotice('');
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setBrandingError('Choose an image file for the dashboard icon.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setBrandingError('Choose an image smaller than 1 MB so it can be saved in this browser.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setBrandingError('The selected image could not be read.');
        return;
      }
      setDashboardIcon(reader.result);
    };
    reader.onerror = () => setBrandingError('The selected image could not be read.');
    reader.readAsDataURL(file);
  };

  const resetDashboardIcon = () => {
    setDashboardIcon('');
    setBrandingError('');
    setBrandingNotice('');
  };

  const isTemplateSite = (site) => {
    return /^calling-card-d(?:[1-9]|10)$/i.test(site.site_id) && !site.client_user_id;
  };

  const activeSiteCount = sites.filter((site) => site.is_active && !isTemplateSite(site)).length;
  const pausedSiteCount = sites.filter((site) => !site.is_active && !isTemplateSite(site)).length;
  const trialSiteCount = sites.filter((site) => site.is_trial).length;

  const sitesNeedingAttention = sites.filter((site) => !isTemplateSite(site)).map((site) => {
    const issues = [];
    if (!site.is_active) issues.push('Site paused');
    if (site.missing_configuration?.length) issues.push(...site.missing_configuration);
    if (!site.client_user_id) issues.push('Client not assigned');
    else if (!site.client_enabled) issues.push('Client access revoked');
    if (site.has_unpublished_draft && site.payment_status !== 'paid') issues.push('Draft waiting for payment');
    if ((site.pending_request_count || 0) > 0) issues.push(`${site.pending_request_count} pending edit request(s)`);
    let readiness;
    if (!site.is_active) readiness = 'Paused';
    else if (site.missing_configuration?.length) readiness = 'Needs setup';
    else if (site.has_unpublished_draft && site.payment_status !== 'paid') readiness = 'Payment required';
    else if (site.has_unpublished_draft) readiness = 'Ready to publish';
    else readiness = 'Live';
    return { ...site, issues: [...new Set(issues)], readiness };
  }).filter((site) => site.issues.length > 0);

  const paymentSites = sites.filter((site) => site.payment_status === 'awaiting_payment');
  const unassignedSites = sites.filter((site) => !site.client_user_id && !isTemplateSite(site));

  const siteOperationalSummary = sites.map((site) => {
    const missingConfiguration = site.missing_configuration || [];
    const hasUnpublishedDraft = Boolean(site.has_unpublished_draft);
    const isTemplate = isTemplateSite(site);
    const category = isTemplate ? 'templates' : site.is_trial ? 'trials' : 'clients';

    const issueCount = isTemplate ? 0 : (
      Number(!site.is_active)
      + missingConfiguration.length
      + Number(!site.client_user_id || !site.client_enabled)
      + Number(site.payment_status !== 'paid' && hasUnpublishedDraft)
      + Number((site.pending_request_count || 0) > 0)
    );

    let readiness;
    if (isTemplate) readiness = 'Template';
    else if (!site.is_active) readiness = site.trial_expired ? 'Expired' : 'Paused';
    else if (missingConfiguration.length) readiness = 'Needs setup';
    else if (hasUnpublishedDraft && site.payment_status !== 'paid') readiness = 'Payment required';
    else if (hasUnpublishedDraft) readiness = 'Ready to publish';
    else readiness = 'Live';

    return { ...site, readiness, issueCount, category, isTemplate };
  });

  const categorizedCounts = {
    clients: siteOperationalSummary.filter((s) => s.category === 'clients').length,
    trials: siteOperationalSummary.filter((s) => s.category === 'trials').length,
    templates: siteOperationalSummary.filter((s) => s.category === 'templates').length,
  };

  const normalizedSiteQuery = siteSearch.trim().toLowerCase();
  const visibleSites = siteOperationalSummary
    .filter((site) => {
      const matchesSearch = !normalizedSiteQuery || [
        site.name,
        site.site_id,
        site.client_email,
        site.public_url,
      ].some((value) => value?.toLowerCase().includes(normalizedSiteQuery));
      if (!matchesSearch) return false;
      if (siteFilter === 'clients') return site.category === 'clients';
      if (siteFilter === 'trials') return site.category === 'trials';
      if (siteFilter === 'templates') return site.category === 'templates';
      if (siteFilter === 'needs_attention') return site.issueCount > 0;
      if (siteFilter === 'draft') return site.has_unpublished_draft;
      if (siteFilter === 'unpaid') return site.payment_status !== 'paid';
      if (siteFilter === 'paused') return !site.is_active;
      if (siteFilter === 'unassigned') return !site.client_user_id;
      if (siteFilter === 'requests') return site.pending_request_count > 0;
      if (siteFilter === 'live') return site.readiness === 'Live';
      return true;
    })
    .sort((a, b) => (
      b.issueCount - a.issueCount
      || (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0)
      || a.name.localeCompare(b.name)
      || a.site_id.localeCompare(b.site_id)
    ));

  const sitesWithUnpublishedChanges = sites.filter((site) => site.has_unpublished_draft).length;
  const totalPendingRequests = sites.reduce((count, site) => count + (site.pending_request_count || 0), 0);
  const sitesRequiringAttention = siteOperationalSummary.filter((site) => site.issueCount > 0).length;
  const liveSiteCount = siteOperationalSummary.filter((site) => site.readiness === 'Live').length;
  const adminDisplayName = session?.user?.user_metadata?.full_name
    || session?.user?.email?.split('@')[0]
    || 'Administrator';
  const adminInitial = adminDisplayName.slice(0, 1).toUpperCase();
  const siteQuickFilterCounts = {
    all: sites.length,
    needs_attention: sitesRequiringAttention,
    requests: totalPendingRequests,
    live: liveSiteCount,
    trials: categorizedCounts.trials,
  };

  if (session === undefined || (session && authorized === null)) {
    return <main className="superadmin-loading" data-theme={theme}><span className="superadmin-spinner" aria-label="Loading" /></main>;
  }

  if (!session) {
    return (
      <main className="superadmin-login-wrap" data-theme={theme}>
        <form className="superadmin-login" onSubmit={handleLogin}>
          <div className="superadmin-brandmark" aria-hidden="true">S</div>
          <p className="superadmin-eyebrow">CONTROL CENTER</p>
          <h1>Super Admin</h1>
          <p className="superadmin-muted">Sign in with your owner account to manage all connected sites.</p>
          <button className="superadmin-theme-toggle login-theme-toggle" type="button" onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>
            <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
          {error && <div className="superadmin-alert error" role="alert">{error}</div>}
          <label>Email address<input name="email" type="email" autoComplete="username" required /></label>
          <label>Password<PasswordInput name="password" autoComplete="current-password" required /></label>
          <button className="superadmin-primary" type="submit" disabled={loginBusy}>{loginBusy ? 'Signing in…' : 'Sign in securely'}</button>
        </form>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="superadmin-login-wrap" data-theme={theme}>
        <section className="superadmin-login">
          <p className="superadmin-eyebrow">ACCESS RESTRICTED</p>
          <h1>Owner access required</h1>
          <p className="superadmin-muted">This account is not authorized to administer sites. Sign in with the owner account assigned in the Supabase super_admins table.</p>
          <button className="superadmin-theme-toggle login-theme-toggle" type="button" onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>
            <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
          {error && <div className="superadmin-alert error" role="alert">{error}</div>}
          <button className="superadmin-secondary" type="button" onClick={handleSignOut}>Sign out</button>
        </section>
      </main>
    );
  }

  return (
    <main className="superadmin-shell" data-theme={theme} data-accent={accentTheme}>
      <aside className="superadmin-sidebar">
        <a className="superadmin-brand" href="#overview" aria-label="Site Control dashboard" onClick={(event) => { event.preventDefault(); navigateTo('overview'); }}>
          <span className="superadmin-brand-icon">N</span>
          <span><strong>NFC SITES</strong><small>Site control center</small></span>
        </a>
        <p className="superadmin-nav-label">WORKSPACE</p>
        <nav className="superadmin-nav" aria-label="Dashboard navigation">
          {dashboardNavigation.map((item) => (
            <a
              key={item.id}
              className={activePage === item.id ? 'selected' : ''}
              aria-current={activePage === item.id ? 'page' : undefined}
              href={`#${item.id}`}
              onClick={(event) => { event.preventDefault(); navigateTo(item.id); }}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span className="superadmin-nav-link-label">{item.label}</span>
              {item.id === 'requests' && totalPendingRequests > 0 && (
                <span className="superadmin-nav-count" aria-label={`${totalPendingRequests} pending`}>
                  {totalPendingRequests}
                </span>
              )}
            </a>
          ))}
        </nav>
        <div className="superadmin-sidebar-account">
          <span className="superadmin-avatar" aria-hidden="true">{session.user.email?.slice(0, 1).toUpperCase()}</span>
          <span className="superadmin-sidebar-identity"><strong>Administrator</strong><small>{session.user.email}</small></span>
          <button type="button" aria-label="Sign out" title="Sign out" onClick={handleSignOut}>↗</button>
        </div>
      </aside>
      <div className="superadmin-workspace">
        <header className="superadmin-topbar">
          <form
            className="superadmin-global-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              navigateTo('sites');
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.3" />
              <path d="m15.5 15.5 4.2 4.2" />
            </svg>
            <input
              type="search"
              aria-label="Search connected sites"
              placeholder="Search sites, clients, or URLs"
              value={siteSearch}
              onFocus={() => {
                if (activePage !== 'sites') navigateTo('sites');
              }}
              onChange={(event) => setSiteSearch(event.target.value)}
            />
            {siteSearch && (
              <button type="button" aria-label="Clear site search" onClick={() => setSiteSearch('')}>
                ×
              </button>
            )}
          </form>
          <div className="superadmin-topbar-actions">
            <button
              className="superadmin-notifications"
              type="button"
              aria-label={totalPendingRequests ? `${totalPendingRequests} pending client requests` : 'Client requests'}
              title="Review client requests"
              onClick={() => navigateTo('requests')}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                <path d="M10 21h4" />
              </svg>
              {totalPendingRequests > 0 && <span>{totalPendingRequests}</span>}
            </button>
            {!isInstalled && (
              <button
                className="superadmin-install-button"
                type="button"
                onClick={installSuperAdmin}
                aria-label="Install Super Admin"
                title="Install Super Admin"
              >
                <span aria-hidden="true">↓</span>
                <span>Install</span>
              </button>
            )}
            <button className="superadmin-theme-toggle" type="button" onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>
              <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
              <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
            </button>
            {installHelp && <span className="superadmin-install-help" role="status">{installHelp}</span>}
            <span className="superadmin-topbar-status"><i /> Shared database connected</span>
            <div className="superadmin-topbar-profile">
              <span className="superadmin-topbar-avatar" aria-hidden="true">{adminInitial}</span>
              <span><strong>{adminDisplayName}</strong><small>Super administrator</small></span>
            </div>
          </div>
        </header>

        <div className="superadmin-content">
          <section className="superadmin-page-heading">
            <div className="superadmin-page-heading-title">
              <div>
                <p className="superadmin-eyebrow">SITE ADMINISTRATION</p>
                <h1>{dashboardPages[activePage]}</h1>
                <p className="superadmin-page-description">
                  {dashboardNavigation.find((item) => item.id === activePage)?.description}
                </p>
              </div>
              {activePage === 'overview' && (
                <button
                  className="superadmin-history-toggle"
                  type="button"
                  aria-label="Show recent admin activity"
                  aria-expanded={activityHistoryOpen}
                  aria-haspopup="dialog"
                  title="Recent admin activity"
                  onClick={openActivityHistory}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6.2 18.2A8.5 8.5 0 1 1 12 20.5" />
                    <path d="M6.2 18.2H2.8v-3.4" />
                    <path d="M12 7.2v5l3.3 2" />
                  </svg>
                </button>
              )}
            </div>
            {activePage === 'overview' && (
              <div className="superadmin-page-heading-actions">
                <div className="superadmin-backup-actions">
                  <button
                    className="superadmin-secondary"
                    type="button"
                    disabled={busyAction !== '' || loading || sites.length === 0}
                    onClick={handleDownloadBackup}
                  >
                    {busyAction === 'download-backup' ? 'Preparing ZIP…' : 'Download backup (.zip)'}
                  </button>
                  <button
                    className="superadmin-primary"
                    type="button"
                    disabled={busyAction !== '' || loading || sites.length === 0}
                    onClick={handleDriveBackup}
                  >
                    {busyAction === 'drive-backup' ? 'Backing up…' : 'Back up now'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {error && <div className="superadmin-alert error" role="alert">{error}</div>}
          {notice && <div className="superadmin-alert success" role="status">{notice}</div>}
          {activePage === 'requests' && !editingRequestId && (
            <section className="superadmin-panel superadmin-dashboard-panel" aria-labelledby="client-requests-title">
              <div className="superadmin-panel-heading">
                <div>
                  <p className="superadmin-eyebrow">CLIENT SUPPORT</p>
                  <h2 id="client-requests-title">Pending edit requests</h2>
                </div>
                <div className="superadmin-page-heading-actions">
                  <span className="superadmin-panel-count" aria-label={`${totalPendingRequests} pending requests`}>{totalPendingRequests}</span>
                  <button className="superadmin-secondary" type="button" onClick={loadDashboardData} disabled={dashboardLoading}>
                    {dashboardLoading ? 'Refreshing…' : 'Refresh'}
                  </button>
                </div>
              </div>
              {dashboardLoading && dashboardData.requests.length === 0 ? <p className="superadmin-muted">Loading requests…</p> : dashboardData.requests.length === 0 ? (
                <p className="superadmin-empty">No pending client changes.</p>
              ) : (
                <div className="superadmin-dashboard-list">
                  {dashboardData.requests.map((request) => {
                    const site = sites.find((item) => item.site_id === request.site_id);
                    const fields = request.request_type === 'products'
                      ? 'Product changes'
                      : Object.keys(request.payload || request.fields || {}).join(', ');
                    return (
                      <article className="superadmin-dashboard-row request" key={request.id}>
                        <div>
                          <strong>{site?.name || request.site_id}</strong>
                          <small>{request.client_email} · {fields || 'Profile update'}</small>
                          <small>{new Date(request.created_at).toLocaleString()}</small>
                          {request.notes && <p>{request.notes}</p>}
                        </div>
                        <button
                          className="superadmin-secondary"
                          type="button"
                          disabled={busyAction !== ''}
                          onClick={() => {
                            setEditingRequestId(request.id);
                            setEditingRequestSiteId(request.site_id);
                          }}
                        >
                          Review request
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
          {activePage === 'requests' && editingRequestId && sites.some((site) => site.site_id === editingRequestSiteId) && (
            <SuperAdminSiteEditor
              site={sites.find((site) => site.site_id === editingRequestSiteId)}
              invoke={invoke}
              onClose={() => {
                setEditingRequestId('');
                setEditingRequestSiteId('');
              }}
              onChanged={() => Promise.all([loadSites(), loadDashboardData()])}
              returnLabel="Back to requests"
              requestOnly
              requestId={editingRequestId}
            />
          )}
          {activePage === 'overview' && (
            <>
              <section className="superadmin-metrics" aria-label="Site summary">
                <article className="superadmin-metric-card"><span className="superadmin-metric-icon">▤</span><div><span>Total sites</span><strong>{sites.length}</strong></div><small>Registered in workspace</small></article>
                <article className="superadmin-metric-card"><span className="superadmin-metric-icon green">●</span><div><span>Active sites</span><strong>{activeSiteCount}</strong></div><small>Available to visitors</small></article>
                <article className="superadmin-metric-card"><span className="superadmin-metric-icon amber">Ⅱ</span><div><span>Paused sites</span><strong>{pausedSiteCount}</strong></div><small>Temporarily unavailable</small></article>
                <article className="superadmin-metric-card"><span className="superadmin-metric-icon blue">▧</span><div><span>Pending requests</span><strong>{totalPendingRequests}</strong></div><small>Waiting for your review</small></article>
              </section>
              {categorizedCounts.clients + categorizedCounts.trials === 0 && !loading && (
                <section className="superadmin-onboarding-card" aria-labelledby="superadmin-get-started-title">
                  <span className="superadmin-onboarding-icon" aria-hidden="true">＋</span>
                  <div>
                    <p className="superadmin-eyebrow">GET STARTED</p>
                    <h2 id="superadmin-get-started-title">Set up your first client site</h2>
                    <p>Create a site, choose a card design, and add the client’s sign-in details. You can review each step before the site goes live.</p>
                  </div>
                  <button className="superadmin-primary" type="button" onClick={() => navigateTo('add-site')}>
                    Create a site
                  </button>
                </section>
              )}
              <section className="superadmin-panel superadmin-sites-panel">
                <div className="superadmin-panel-heading">
                  <div><p className="superadmin-eyebrow">WORKSPACE</p><h2>Site overview</h2></div>
                  <button className="superadmin-secondary" type="button" onClick={() => navigateTo('sites')}>View all sites</button>
                </div>
                {sites.length === 0 ? <p className="superadmin-empty">No sites are connected yet. Add a site to get started.</p> : (
                  <div className="superadmin-overview-sites">
                    {sites.slice(0, 4).map((site) => (
                      <article className="superadmin-overview-site" key={site.site_id}>
                        <span className="superadmin-site-mark" aria-hidden="true">{site.name?.slice(0, 1).toUpperCase() || 'S'}</span>
                        <span><strong>{site.name}</strong><small>{site.client_email || 'No client login assigned'}</small></span>
                        <span className={`superadmin-status ${site.is_active ? 'active' : ''}`}>{site.is_active ? 'Active' : 'Paused'}</span>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {activePage === 'sites' && (
            <section className="superadmin-panel superadmin-sites-panel">
              <div className="superadmin-panel-heading">
                <div><p className="superadmin-eyebrow">WORKSPACE</p><h2>Connected sites</h2></div>
                <div className="superadmin-page-heading-actions">
                  <button className="superadmin-secondary" type="button" onClick={loadSites} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh list'}</button>
                  <button className="superadmin-primary" type="button" onClick={() => navigateTo('add-site')}>Add a site</button>
                </div>
              </div>
              <div className="superadmin-sites-summary" aria-label="Site operations summary">
                <article>
                  <span>Attention required</span>
                  <strong>{sitesRequiringAttention}</strong>
                  <button type="button" onClick={() => openSitesFilter('needs_attention')}>View issues</button>
                </article>
                <article>
                  <span>Active clients</span>
                  <strong>{categorizedCounts.clients}</strong>
                  <button type="button" onClick={() => openSitesFilter('clients')}>View clients</button>
                </article>
                <article>
                  <span>Prospect trials</span>
                  <strong>{categorizedCounts.trials}</strong>
                  <button type="button" onClick={() => openSitesFilter('trials')}>View trials</button>
                </article>
                <article>
                  <span>Pending edit requests</span>
                  <strong>{totalPendingRequests}</strong>
                  <button type="button" onClick={() => openSitesFilter('requests')}>View requests</button>
                </article>
              </div>
              {showHostingInfo && (
                <div className="superadmin-hosting-info" role="status">
                  <strong>Hosting is not checked automatically.</strong>
                  <span>This dashboard does not currently run availability checks, so “Not monitored” does not mean the site is down. Open Connected sites below and use each site’s public URL to check it manually.</span>
                  <button type="button" className="superadmin-secondary" onClick={() => openSitesFilter('all')}>View site URLs</button>
                </div>
              )}
              <div className="superadmin-site-tabs" role="group" aria-label="Quick site filters">
                {siteQuickFilters.map((filter) => (
                  <button
                    key={filter.value}
                    type="button"
                    className={siteFilter === filter.value ? 'selected' : ''}
                    aria-pressed={siteFilter === filter.value}
                    onClick={() => setSiteFilter(filter.value)}
                  >
                    {filter.label}
                    <span>{siteQuickFilterCounts[filter.value]}</span>
                  </button>
                ))}
              </div>
              <div className="superadmin-sites-toolbar">
                <label className="superadmin-sites-filter">Filter by
                  <select value={siteFilter} onChange={(event) => setSiteFilter(event.target.value)}>
                    {siteFilterOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <p className="superadmin-sites-result-count" aria-live="polite">
                  Showing <strong>{visibleSites.length}</strong> of <strong>{sites.length}</strong> sites
                </p>
              </div>
              {loading && sites.length === 0 ? <p className="superadmin-muted">Loading your sites…</p> : null}
              {!loading && !error && sites.length === 0 ? <p className="superadmin-empty">No sites are connected yet. Use “Add a site” to create your first workspace.</p> : null}
              {editingSiteId && sites.some((site) => site.site_id === editingSiteId) ? (
                <SuperAdminSiteEditor
                  site={sites.find((site) => site.site_id === editingSiteId)}
                  invoke={invoke}
                  onClose={() => {
                    setEditingSiteId('');
                    setEditingRequestId('');
                    setEditingRequestSiteId('');
                  }}
                  onChanged={() => Promise.all([loadSites(), loadDashboardData()])}
                />
              ) : <div className="superadmin-site-list">
                {visibleSites.map((site) => (
                  <article className="superadmin-site" key={site.site_id}>
                    <div className="superadmin-site-main">
                      <span className="superadmin-site-mark" aria-hidden="true">{site.name?.slice(0, 1).toUpperCase() || 'S'}</span>
                      <div className="superadmin-site-details">
                        <div className="superadmin-site-titleline">
                          {editingTitleSiteId === site.site_id ? (
                            <form className="superadmin-title-edit" onSubmit={(event) => saveSiteTitle(event, site)}>
                              <input
                                aria-label={`Card title for ${site.site_id}`}
                                autoFocus
                                maxLength={120}
                                value={editingSiteTitle}
                                onChange={(event) => setEditingSiteTitle(event.target.value)}
                                disabled={busyAction !== ''}
                              />
                              <button type="submit" className="superadmin-secondary superadmin-title-edit-save" disabled={busyAction !== ''}>Save</button>
                              <button type="button" className="superadmin-secondary superadmin-title-edit-cancel" disabled={busyAction !== ''} onClick={() => { setEditingTitleSiteId(''); setEditingSiteTitle(''); }}>Cancel</button>
                            </form>
                          ) : (
                            <>
                              <h3>{site.name}</h3>
                              <button
                                type="button"
                                className="superadmin-secondary superadmin-title-edit-trigger"
                                aria-label={`Edit card title for ${site.name}`}
                                title="Edit card title"
                                disabled={busyAction !== ''}
                                onClick={() => { setEditingTitleSiteId(site.site_id); setEditingSiteTitle(site.name || ''); setError(''); }}
                              >
                                <i className="fa-solid fa-pen" aria-hidden="true" />
                              </button>
                            </>
                          )}
                          {editingTitleSiteId !== site.site_id && <span className={`superadmin-status ${site.is_active ? 'active' : ''}`}>{site.is_active ? 'Active' : 'Paused'}</span>}
                          {editingTitleSiteId !== site.site_id && canDeleteSite(site) && (
                            <button
                              type="button"
                              className="superadmin-danger superadmin-site-delete"
                              disabled={busyAction !== ''}
                              aria-label={`Delete ${site.name}`}
                              title={`Delete ${site.name}`}
                              onClick={() => runSiteAction(
                                site,
                                'delete_site',
                                `Permanently delete ${site.name} (${site.site_id}), including its client login, isolated tables, content, and uploaded images? This cannot be undone.`,
                              )}
                            >
                              <i className="fa-solid fa-trash" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                        <code>{site.site_id}</code>
                        <span className="superadmin-site-design">Card design · {getUiTemplateName(site.ui_template)}</span>
                        <a className="superadmin-site-url" href={site.public_url} target="_blank" rel="noreferrer">{site.public_url || 'No public URL configured'}</a>
                        {site.is_trial && (
                          <div className="superadmin-trial-kpi-card">
                            <div className="superadmin-trial-kpi-header">
                              <span className="superadmin-trial-kpi-badge">
                                {site.trial_expired ? 'TRIAL EXPIRED' : 'ACTIVE TRIAL'}
                              </span>
                              <span className="superadmin-trial-kpi-expiry">
                                {site.trial_ends_at
                                  ? `Expires ${new Date(site.trial_ends_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} at ${new Date(site.trial_ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                  : 'No expiration date'}
                              </span>
                            </div>
                            <div className="superadmin-trial-kpi-grid">
                              <div className="superadmin-trial-kpi-item">
                                <span className="superadmin-trial-kpi-val">{site.usage_last_7_days?.page_views || 0}</span>
                                <span className="superadmin-trial-kpi-lbl">TOTAL VIEWS</span>
                              </div>
                              <div className="superadmin-trial-kpi-item">
                                <span className="superadmin-trial-kpi-val">{site.usage_last_7_days?.unique_visitors || 0}</span>
                                <span className="superadmin-trial-kpi-lbl">UNIQUE BROWSERS</span>
                              </div>
                              <div className="superadmin-trial-kpi-item">
                                <span className="superadmin-trial-kpi-val">
                                  {site.usage_last_7_days?.last_visit_at
                                    ? new Date(site.usage_last_7_days.last_visit_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                    : 'None'}
                                </span>
                                <span className="superadmin-trial-kpi-lbl">LAST ACTIVITY</span>
                              </div>
                            </div>
                            {getClientAdminUrl(site) && (
                              <div className="superadmin-trial-kpi-footer">
                                <a href={getClientAdminUrl(site)} target="_blank" rel="noreferrer" className="superadmin-trial-admin-link">
                                  Access client portal &rarr;
                                </a>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="superadmin-client-summary">
                        <small>CLIENT ACCOUNT</small>
                        <span>{site.client_email || 'No login assigned'}</span>
                        <em className={site.client_user_id && site.client_enabled ? 'enabled' : ''}>{site.client_user_id && site.client_enabled ? 'Access enabled' : site.client_user_id ? 'Access revoked' : 'Not configured'}</em>
                        {credential?.siteId === site.site_id && (
                          <div className="superadmin-client-password">
                            <div className="superadmin-client-password-heading">
                              <small>NEW PASSWORD · TEMPORARY</small>
                              <button type="button" onClick={() => { setCredential(null); setNotice('Temporary password cleared from this page.'); }}>Clear</button>
                            </div>
                            <PasswordInput
                              autoComplete="off"
                              aria-label={`Temporary password for ${credential.email}`}
                              readOnly
                              value={credential.password}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="superadmin-site-operational">
                      <span className={`superadmin-readiness ${site.readiness.toLowerCase().replaceAll(' ', '-')}`}>{site.readiness}</span>
                      <span className="superadmin-operational-item"><small>CONTENT</small><strong>{site.has_unpublished_draft ? 'Unpublished changes' : 'Live content'}</strong><time dateTime={site.published_at || undefined}>{site.published_at ? `Published ${new Date(site.published_at).toLocaleDateString()}` : 'Publish time not tracked'}</time></span>
                      <span className="superadmin-operational-item"><small>EDIT REQUESTS</small><strong>{site.pending_request_count || 0} pending</strong>{site.oldest_pending_request_at && <time dateTime={site.oldest_pending_request_at}>Oldest waiting {formatAge(site.oldest_pending_request_at)} · {new Date(site.oldest_pending_request_at).toLocaleDateString()}</time>}</span>
                      {!site.isTemplate && site.missing_configuration?.length > 0 && <p className="superadmin-config-warning">Missing configuration: {site.missing_configuration.join(', ')}</p>}
                    </div>
                    <div className="superadmin-site-actions">
                      <button type="button" className="superadmin-manage-link" disabled={busyAction !== ''}                                             onClick={() => { setEditingSiteId(site.site_id); setEditingRequestId(''); setEditingRequestSiteId(''); }}>Edit site</button>
                      {site.client_user_id && site.client_enabled ? <>
                        <button type="button" className="superadmin-secondary" disabled={busyAction !== ''} onClick={() => { setResetSite(site); setResetPassword(''); setResetPasswordConfirm(''); setError(''); }}>Change password</button>
                      </> : site.client_user_id ? (
                        <button type="button" className="superadmin-secondary" disabled={busyAction !== ''} onClick={() => runSiteAction(site, 'restore_client', `Restore ${site.client_email}'s access to ${site.name}?`)}>Restore access</button>
                      ) : !site.isTemplate ? (
                        <button type="button" className="superadmin-secondary" disabled={busyAction !== ''} onClick={() => { setAssignSite(site); setAssignEmail(''); setAssignPassword(''); setAssignPasswordConfirm(''); setError(''); }}>Create client login</button>
                      ) : null}
                      {site.is_trial && <button type="button" className="superadmin-secondary" disabled={busyAction !== ''} onClick={() => runSiteAction(site, 'extend_trial', `Extend ${site.name}'s preview by 7 days?`)}>Extend 7 days</button>}
                      {!site.isTemplate && (
                        <div className="superadmin-site-priority-actions">
                          {site.client_user_id && site.client_enabled && <>
                            <button type="button" className="superadmin-secondary" disabled={busyAction !== ''} onClick={() => { setEmailSite(site); setClientEmail(''); setReplacementPassword(''); setReplacementPasswordConfirm(''); setError(''); }}>Replace login</button>
                            <button type="button" className="superadmin-danger" disabled={busyAction !== ''} onClick={() => runSiteAction(site, 'revoke_client', `Revoke ${site.client_email}'s access to ${site.name}?`)}>Revoke access</button>
                          </>}
                          {(!site.is_trial || !site.trial_expired) && (
                            <button
                              type="button"
                              className={site.is_active ? 'superadmin-danger' : 'superadmin-secondary'}
                              disabled={busyAction !== ''}
                              aria-label={site.is_active ? `Take ${site.name} offline now` : `Bring ${site.name} back online`}
                              title={site.is_active ? 'Immediately block public and client-admin access; keep site data.' : 'Restore public and client-admin access.'}
                              onClick={() => runSiteAction(site, 'set_site_active')}
                            >
                              {busyAction === `set_site_active:${site.site_id}`
                                ? site.is_active ? 'Taking offline…' : 'Bringing online…'
                                : site.is_active ? 'Take offline' : 'Bring online'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
                {visibleSites.length === 0 && sites.length > 0 && <p className="superadmin-empty">No sites match this search and filter.</p>}
              </div>}
            </section>
          )}

          {activePage === 'add-site' && <section className="superadmin-panel superadmin-create-panel">
            <div className="superadmin-panel-heading">
              <div><p className="superadmin-eyebrow">NEW WORKSPACE</p><h2>Add a site and client</h2></div>
              <label className="superadmin-trial-header-toggle">
                <input type="checkbox" checked={form.is_trial} onChange={(event) => setForm({ ...form, is_trial: event.target.checked })} />
                <span>Create a time-limited prospect preview</span>
              </label>
            </div>
            <form className="superadmin-form superadmin-create-form" onSubmit={handleCreateSite}>
              <label>Site ID<input value={form.site_id} onChange={(event) => setForm({ ...form, site_id: event.target.value })} placeholder="e.g. acme-cards" pattern="[a-z0-9][a-z0-9-]{1,39}" maxLength={40} required /></label>
              <label>Business / site name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Acme Business" maxLength={120} required /></label>
              <label>Client card design
                <select value={form.ui_template} onChange={(event) => setForm({ ...form, ui_template: event.target.value })}>
                  {uiTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
                </select>
              </label>
              {form.is_trial ? <>
                <label>Trial length (days)<input type="number" min="1" max="30" step="1" value={form.trial_days} onChange={(event) => setForm({ ...form, trial_days: event.target.value })} required /></label>
                <p className="superadmin-form-note">Preview link: https://calling-card-d10.web.app/?site_id={form.site_id || 'your-site-id'}. The preview uses the selected design and starts with blank data. Anyone with the link can view it, so do not add confidential information.</p>
              </> : <>
                <label>Public website base URL<input type="url" value={form.public_url} onChange={(event) => setForm({ ...form, public_url: event.target.value })} placeholder="https://callingcard.web.app" required /></label>
                <label className="superadmin-exact-url-toggle">
                  <input type="checkbox" checked={form.use_exact_url} onChange={(event) => setForm({ ...form, use_exact_url: event.target.checked })} />
                  <span>Use URL exactly as entered (no site path)</span>
                </label>
                <p className="superadmin-form-note">Client link: {form.site_id ? getPublicSiteUrl(form.public_url, form.site_id, form.use_exact_url) || 'Enter a valid HTTPS base URL.' : form.use_exact_url ? form.public_url : 'https://callingcard.web.app/your-site-id'}</p>
                {form.use_exact_url && <p className="superadmin-form-note">{getExactUrlHelpText(form.public_url, form.site_id)}</p>}
              </>}
              <label>Client email<input type="email" value={form.client_email} onChange={(event) => setForm({ ...form, client_email: event.target.value })} placeholder="client@example.com" required /></label>
              <label>Client password<PasswordInput autoComplete="new-password" minLength={12} maxLength={128} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /></label>
              <label>Confirm client password<PasswordInput autoComplete="new-password" minLength={12} maxLength={128} value={form.confirm_password} onChange={(event) => setForm({ ...form, confirm_password: event.target.value })} required /></label>
              <button className="superadmin-primary" type="submit" disabled={busyAction === 'create'}>{busyAction === 'create' ? 'Creating…' : 'Create site and login'}</button>
            </form>
          </section>}

          {activePage === 'settings' && (
            <section className="superadmin-panel superadmin-settings-panel" aria-labelledby="superadmin-settings-title">
              <div className="superadmin-panel-heading">
                <div>
                  <p className="superadmin-eyebrow">PREFERENCES</p>
                  <h2 id="superadmin-settings-title">Settings</h2>
                </div>
              </div>
              <div className="superadmin-settings-row">
                <div>
                  <strong>Appearance</strong>
                  <small>Choose the display theme for this browser.</small>
                </div>
                <button className="superadmin-secondary" type="button" onClick={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}>
                  <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
                  Switch to {theme === 'light' ? 'dark' : 'light'} mode
                </button>
              </div>
              <div className="superadmin-settings-theme-section">
                <div>
                  <strong>Permanent Default Theme Color</strong>
                  <small>Choose the default accent color for the Super Admin dashboard. This preference is saved in this browser and does not change client sites.</small>
                </div>
                <div className="superadmin-settings-theme-grid" role="group" aria-label="Permanent default dashboard theme color">
                  {dashboardThemes.map((option) => (
                    <button
                      className={`superadmin-settings-theme-option${accentTheme === option.id ? ' selected' : ''}`}
                      type="button"
                      key={option.id}
                      aria-pressed={accentTheme === option.id}
                      onClick={() => setAccentTheme(option.id)}
                    >
                      <span className="superadmin-settings-theme-swatch" style={{ background: option.swatch }} aria-hidden="true" />
                      <span>{option.name}</span>
                      {accentTheme === option.id && <span className="superadmin-settings-theme-check" aria-label="Selected">✓</span>}
                    </button>
                  ))}
                </div>
              </div>
              <section className="superadmin-website-settings" aria-labelledby="superadmin-website-settings-title">
                <div className="superadmin-website-settings-heading">
                  <h3 id="superadmin-website-settings-title">Website Settings</h3>
                  <p>Customize the Super Admin browser title and icon. These settings are saved only in this browser.</p>
                </div>
                <div className="superadmin-website-settings-fields">
                  <label>
                    Browser Tab Title
                    <input
                      type="text"
                      maxLength={60}
                      value={dashboardTitle}
                      onChange={(event) => {
                        setDashboardTitle(event.target.value);
                        setBrandingError('');
                        setBrandingNotice('');
                      }}
                    />
                  </label>
                  <div className="superadmin-dashboard-icon-setting">
                    <span className="superadmin-dashboard-icon-label">Site &amp; App Icon</span>
                    <div className="superadmin-dashboard-icon-controls">
                      <img
                        className="superadmin-dashboard-icon-preview"
                        src={dashboardIcon || defaultFaviconRef.current}
                        alt="Super Admin icon preview"
                        style={dashboardIcon ? { objectPosition: getImageFocalInfo(dashboardIcon).objectPosition } : undefined}
                      />
                      <div className="superadmin-dashboard-icon-actions">
                        <label className="superadmin-secondary superadmin-dashboard-icon-upload">
                          Choose File
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(event) => {
                              handleDashboardIconUpload(event.currentTarget.files?.[0]);
                              event.currentTarget.value = '';
                            }}
                          />
                        </label>
                        <button className="superadmin-secondary" type="button" onClick={resetDashboardIcon}>Use default icon</button>
                        {dashboardIcon && (
                          <button
                            className="superadmin-secondary"
                            type="button"
                            onClick={() => setDashboardIconFraming(dashboardIcon)}
                          >
                            Adjust Framing
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                {brandingError && <p className="superadmin-alert error" role="alert">{brandingError}</p>}
                {brandingNotice && <p className="superadmin-alert success" role="status">{brandingNotice}</p>}
                <div className="superadmin-website-settings-footer">
                  <button className="superadmin-primary" type="button" onClick={saveDashboardBranding}>
                    Save Website Settings
                  </button>
                </div>
              </section>
              <div className="superadmin-settings-row">
                <div>
                  <strong>Administrator account</strong>
                  <small>{session.user.email}</small>
                </div>
                <button className="superadmin-secondary" type="button" onClick={handleSignOut}>Sign out</button>
              </div>
            </section>
          )}
        </div>
      </div>
      {activityHistoryOpen && (
        <div
          className="superadmin-history-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setActivityHistoryOpen(false);
          }}
        >
          <section className="superadmin-history-modal" role="dialog" aria-modal="true" aria-labelledby="superadmin-activity-title">
            <header className="superadmin-history-modal-header">
              <div>
                <p className="superadmin-eyebrow">AUDIT TRAIL</p>
                <h2 id="superadmin-activity-title">Recent admin activity</h2>
                <p className="superadmin-section-note">Site and client-account changes made by super admins.</p>
              </div>
              <div className="superadmin-history-modal-actions">
                <button className="superadmin-secondary" type="button" onClick={loadDashboardData} disabled={dashboardLoading}>
                  {dashboardLoading ? 'Refreshing…' : 'Refresh'}
                </button>
                <button className="superadmin-history-close" type="button" aria-label="Close activity history" onClick={() => setActivityHistoryOpen(false)}>
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            </header>
            <div className="superadmin-history-modal-content">
              {dashboardLoading && dashboardData.activity.length === 0 ? <p className="superadmin-muted">Loading activity…</p> : dashboardData.activity.length === 0 ? <p className="superadmin-empty">No admin activity recorded yet.</p> : (
                <div className="superadmin-dashboard-list">
                  {dashboardData.activity.map((item) => (
                    <article className="superadmin-dashboard-row activity" key={item.id}>
                      <div><strong>{item.description}</strong><small>{sites.find((site) => site.site_id === item.site_id)?.name || 'Workspace'} · {item.actor_email}</small></div>
                      <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}
      {assignSite && (
        <div className="superadmin-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busyAction) {
            setAssignSite(null);
            setAssignPassword('');
            setAssignPasswordConfirm('');
          }
        }}>
          <form className="superadmin-login superadmin-assign-modal" onSubmit={handleAssignClient} aria-labelledby="assign-client-title">
            <p className="superadmin-eyebrow">CLIENT ACCESS</p>
            <h2 id="assign-client-title">Create login for {assignSite.name}</h2>
            <p className="superadmin-muted">Choose a password between 12 and 128 characters for this client.</p>
            {error && <div className="superadmin-alert error" role="alert">{error}</div>}
            <label>Client email<input type="email" autoComplete="email" required value={assignEmail} onChange={(event) => setAssignEmail(event.target.value)} /></label>
            <label>Client password<PasswordInput autoComplete="new-password" minLength={12} maxLength={128} required value={assignPassword} onChange={(event) => setAssignPassword(event.target.value)} /></label>
            <label>Confirm client password<PasswordInput autoComplete="new-password" minLength={12} maxLength={128} required value={assignPasswordConfirm} onChange={(event) => setAssignPasswordConfirm(event.target.value)} /></label>
            <div className="superadmin-site-actions">
              <button className="superadmin-secondary" type="button" disabled={busyAction !== ''} onClick={() => { setAssignSite(null); setAssignPassword(''); setAssignPasswordConfirm(''); }}>Cancel</button>
              <button className="superadmin-primary" type="submit" disabled={busyAction !== ''}>{busyAction ? 'Creating…' : 'Create login'}</button>
            </div>
          </form>
        </div>
      )}
      {resetSite && (
        <div className="superadmin-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busyAction) {
            setResetSite(null);
            setResetPassword('');
            setResetPasswordConfirm('');
          }
        }}>
          <form className="superadmin-login superadmin-assign-modal" onSubmit={handleResetClientPassword} aria-labelledby="reset-client-password-title">
            <p className="superadmin-eyebrow">CLIENT ACCESS</p>
            <h2 id="reset-client-password-title">Set a new password for {resetSite.name}</h2>
            <p className="superadmin-muted">The current password will stop working. Choose 12 to 128 characters.</p>
            {error && <div className="superadmin-alert error" role="alert">{error}</div>}
            <label>New client password<PasswordInput autoComplete="new-password" minLength={12} maxLength={128} required value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} /></label>
            <label>Confirm new password<PasswordInput autoComplete="new-password" minLength={12} maxLength={128} required value={resetPasswordConfirm} onChange={(event) => setResetPasswordConfirm(event.target.value)} /></label>
            <div className="superadmin-site-actions">
              <button className="superadmin-secondary" type="button" disabled={busyAction !== ''} onClick={() => { setResetSite(null); setResetPassword(''); setResetPasswordConfirm(''); }}>Cancel</button>
              <button className="superadmin-primary" type="submit" disabled={busyAction !== ''}>{busyAction ? 'Saving…' : 'Save new password'}</button>
            </div>
          </form>
        </div>
      )}
      {emailSite && (
        <div className="superadmin-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busyAction) {
            setEmailSite(null);
            setClientEmail('');
            setReplacementPassword('');
            setReplacementPasswordConfirm('');
          }
        }}>
          <form className="superadmin-login superadmin-assign-modal" onSubmit={handleChangeClientEmail} aria-labelledby="change-client-email-title">
            <p className="superadmin-eyebrow">CLIENT ACCESS</p>
            <h2 id="change-client-email-title">Create a separate login for {emailSite.name}</h2>
            <p className="superadmin-muted">This creates a new account for this site only. The previous Gmail and its access to other sites will remain unchanged. The new account gets the password you set below.</p>
            {error && <div className="superadmin-alert error" role="alert">{error}</div>}
            <label>New client Gmail or email<input type="email" autoComplete="email" required value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} /></label>
            <label>New client password<PasswordInput autoComplete="new-password" minLength={12} maxLength={128} required value={replacementPassword} onChange={(event) => setReplacementPassword(event.target.value)} /></label>
            <label>Confirm new client password<PasswordInput autoComplete="new-password" minLength={12} maxLength={128} required value={replacementPasswordConfirm} onChange={(event) => setReplacementPasswordConfirm(event.target.value)} /></label>
            <div className="superadmin-site-actions">
              <button className="superadmin-secondary" type="button" disabled={busyAction !== ''} onClick={() => { setEmailSite(null); setClientEmail(''); setReplacementPassword(''); setReplacementPasswordConfirm(''); }}>Cancel</button>
              <button className="superadmin-primary" type="submit" disabled={busyAction !== ''}>{busyAction === `email:${emailSite.site_id}` ? 'Creating…' : 'Create replacement login'}</button>
            </div>
          </form>
        </div>
      )}
      <SuperAdminDigiAI
        invoke={invoke}
        currentContext={{
          active_page: activePage,
          editing_site_id: editingSiteId || null,
          editing_site_name: editingSiteId ? sites.find((s) => s.site_id === editingSiteId)?.name : null
        }}
        onDataChanged={(updatedSiteId) => {
          window.dispatchEvent(new CustomEvent('digi:content_updated', { detail: { site_id: updatedSiteId } }));
          loadSites();
          loadDashboardData();
        }}
      />
      {dashboardIconFraming && (
        <ImageFocalModal
          imageUrl={dashboardIconFraming}
          title="Adjust Super Admin Icon Framing"
          previewShape="square"
          onSave={setDashboardIcon}
          onClose={() => setDashboardIconFraming('')}
        />
      )}
      <nav className="superadmin-mobile-nav" aria-label="Primary navigation">
        {mobileDashboardNavigation.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${item.id === 'overview' ? 'superadmin-mobile-dashboard ' : ''}${activePage === item.id ? 'active' : ''}`}
            aria-current={activePage === item.id ? 'page' : undefined}
            aria-label={item.label}
            onClick={() => navigateTo(item.id)}
          >
            <span aria-hidden="true">{item.icon}</span>
            <small>{item.mobileLabel}</small>
            {item.id === 'requests' && totalPendingRequests > 0 && (
              <span className="superadmin-mobile-nav-count" aria-label={`${totalPendingRequests} pending`}>
                {totalPendingRequests}
              </span>
            )}
          </button>
        ))}
      </nav>
    </main>
  );
}

export default SuperAdmin;
