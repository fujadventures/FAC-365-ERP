# Asset Management Sidebar Fix

## Issue: 12 Submenu Items Not Showing Under Asset Management

## Root Causes Identified

1. **erp_hidden_modules in localStorage** - Sidebar reads hidden modules from browser storage
2. **User role** - Only Super Admin/admin shows all 12 children
3. **Hard refresh needed** - Changes require Ctrl+F5

## Solution Steps

### Step 1: Clear Hidden Modules
Open Browser Developer Tools (F12) → Application → LocalStorage → http://localhost:3000 → Delete key `erp_hidden_modules` → Clear site data

### Step 2: Hard Refresh + Super Admin Login
1. Go to http://localhost:3000
2. **Ctrl+F5** (hard refresh - critical)
3. Login as **admin** / `admin123` (Super Admin role)
4. Click Asset Management in sidebar

### Step 3: Expected Result
Asset Management should expand showing all 12 items:
- Asset Dashboard ✅
- All Assets ✅
- Asset Categories ✅
- Asset Assignments ✅
- Maintenance ✅
- **Work Orders** ✅
- **Calendar** ✅
- **Warranties** ✅
- **Vendors** ✅
- **Asset Tags** ✅
- Asset Reports ✅
- Asset Settings ✅

## Technical Details

### constants.ts (Verified)
- `src/data/constants.ts` line 35-48: `children` array added with all 12 submenu items
- IDs: asset-dashboard, all-assets, asset-categories, asset-assignments, maintenance, work-orders, calendar, warranties, vendors, tags, asset-reports, asset-settings

### Sidebar.tsx Logic
- Line 29-33: Filters children by allowedIds and hiddenIds
- Line 35: `if (visibleChildren.length === 0) return null;` — if all children hidden, parent vanishes
- Line 128-134: Reads `erp_hidden_modules` from localStorage

### getAllowedModules (Verified)
- Includes all 12 module IDs for Super Admin/admin/Manager roles
- Line 149-150: `work-orders, warranties, vendors, tags, calendar, asset-reports, asset-settings, asset-dashboard, all-assets, asset-categories, asset-assignments, maintenance`

## If Still Not Working

1. Check browser Console (F12) for JavaScript errors
2. Try Incognito/Private mode (no cached localStorage)
3. Verify login: username:admin, password:admin123 → role:Super Admin
4. Ensure dev server is running with the constants.ts changes