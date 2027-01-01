/* Ax Tools: minimal bridge between the panel and the Adobe host application.
   Only what the panel uses. The CEP runtime provides window.__adobe_cep__. */
(function (global) {
    'use strict';
    function runtime() { return global.__adobe_cep__ || null; }

    function Bridge() {}
    Bridge.THEME_COLOR_CHANGED_EVENT = 'com.adobe.csxs.events.ThemeColorChanged';

    Bridge.prototype.getHostEnvironment = function () {
        try { return JSON.parse(runtime().getHostEnvironment()); }
        catch (e) {
            return { appName: 'ILST', appVersion: '0',
                appSkinInfo: { panelBackgroundColor: { color: { red: 43, green: 43, blue: 43, alpha: 255 } } } };
        }
    };
    Bridge.prototype.evalScript = function (script, done) {
        var reply = typeof done === 'function' ? done : function () {};
        try { runtime().evalScript(script, reply); }
        catch (e) { reply('EvalScript error: ' + e.message); }
    };
    Bridge.prototype.addEventListener = function (type, listener, context) {
        try { runtime().addEventListener(type, listener, context); } catch (e) {}
    };
    Bridge.prototype.getSystemPath = function (kind) {
        try { return runtime().getSystemPath(kind); } catch (e) { return ''; }
    };

    Bridge.prototype.requestOpenExtension = function (id, params) {
        try { runtime().requestOpenExtension(id, params); } catch (e) {}
    };

    global.CSInterface = Bridge;
    global.SystemPath = { EXTENSION: 'extension' };
}(window));
