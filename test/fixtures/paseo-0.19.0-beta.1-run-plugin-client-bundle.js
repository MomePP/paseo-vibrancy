_e.runPluginClientBundle=function(e,s,p,b=()=>{}){const y=e.pluginId,O={surfaces:[],settingsScreens:[],sidebarViews:[],sidebarItems:{header:[],footer:[]},legacySidebarItems:[],workspaceRowBadgeItems:[],filePanels:[],composerItems:[],newWorkspaceItems:[],worksp
/* … */
(e){if(K)throw new Error("Plugin has stopped");return L(p.addHeaderButton(e))}},ne=(0,S.evaluatePluginSource)(s,e);if("function"!=typeof ne)throw new Error(`Plugin ${y} client bundle is not executable`);const re=ne(e=>{if("@getpaseo/plugin/client/react-native"===e)return T;if("@g
