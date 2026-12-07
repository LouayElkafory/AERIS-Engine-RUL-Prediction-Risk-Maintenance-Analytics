import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Icon, type IconName } from './Icon'
import { useActiveDataset } from '../state/ActiveDatasetContext'

const navItems: Array<{ to: string; label: string; icon: IconName; match?: boolean }> = [
  { to: '/fleet', label: 'Fleet Overview', icon: 'grid' },
  { to: '/engines', label: 'Engine Details', icon: 'engine', match: true },
  { to: '/costs', label: 'Cost Comparison', icon: 'cost' },
  { to: '/model', label: 'Model Performance', icon: 'model' },
  { to: '/your-file', label: 'Your File Analysis', icon: 'model' },
]

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const location = useLocation()
  const { activeDataset, clearActiveDataset } = useActiveDataset()

  const pageName = location.pathname.startsWith('/engines') ? 'Engine Details' :
    location.pathname.startsWith('/costs') ? 'Maintenance Cost Comparison' :
      location.pathname.startsWith('/model') ? 'Model Performance & Data Context' :
        location.pathname.startsWith('/your-file') ? 'Your File Analysis' : 'Fleet Overview'

  return (
    <div className={`app-shell${collapsed ? ' app-shell--collapsed' : ''}`}>
      {mobileOpen && <button className="mobile-scrim" type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar${collapsed ? ' sidebar--collapsed' : ''}${mobileOpen ? ' sidebar--mobile-open' : ''}`}>
        <div className="brand"><span className="brand-word">AERIS</span><span className="brand-subtitle">Engine Risk &amp; Maintenance Analytics</span></div>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={!item.match} onClick={() => setMobileOpen(false)} className={({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`} title={collapsed ? item.label : undefined}>
              <Icon name={item.icon} size={18} /><span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <button className="sidebar-collapse" type="button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          <Icon name="chevron" size={15} className={collapsed ? '' : 'rotate-180'} /><span>{collapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
        </button>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <button className="mobile-menu-button icon-button" type="button" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Icon name="menu" size={20} /></button>
          <NavLink className="mobile-brand" to="/fleet" aria-label="Aeris home">AERIS</NavLink>
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>Remaining useful life analysis &amp; maintenance planning</strong></div>
          <div className="topbar-actions">
            {activeDataset && <button type="button" onClick={clearActiveDataset} title="Return Fleet, Engine, and Cost pages to the 80-engine evaluation cohort" style={{ border: '1px solid #c7d8d0', borderRadius: 999, background: '#edf6f1', color: '#294038', padding: '6px 10px', fontSize: 11, cursor: 'pointer', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              Active upload: {activeDataset.datasetName} · {activeDataset.engineCount} engines · × Clear
            </button>}
            <div className="notification-wrap">
              <button className={`icon-button${notificationsOpen ? ' icon-button--active' : ''}`} type="button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((value) => !value)}><Icon name="bell" size={18} /></button>
              {notificationsOpen && <div className="notification-popover"><strong>Notifications</strong><span>No notifications are available.</span></div>}
            </div>
            <span className="workspace-user">FD001 workspace</span>
          </div>
        </header>
        <nav className="mobile-nav" aria-label="Dashboard navigation">
          {navItems.map((item) => <NavLink key={item.to} to={item.to} end={!item.match} className={({ isActive }) => `mobile-nav-link${isActive ? ' mobile-nav-link--active' : ''}`}>
            <Icon name={item.icon} size={15} /><span>{item.label}</span>
          </NavLink>)}
        </nav>
        <main className="main-content" id="main-content">
          <div className="mobile-page-label">{pageName}</div>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
