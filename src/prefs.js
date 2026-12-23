// ---- Odyssey's own choices. They come after Firefox's, so they win. ----

// Odyssey updates itself (see Odyssey.sys.mjs). Mozilla's updater would put Firefox in its place.
pref("app.update.enabled", false);
pref("app.update.auto", false);
pref("app.update.url", "");
pref("app.update.background.enabled", false);
pref("app.update.service.enabled", false);
pref("app.update.checkInstallTime", false);

// Nothing about the person goes to Mozilla or to anyone else.
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("datareporting.usage.uploadEnabled", false);
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.server", "");
pref("toolkit.telemetry.archive.enabled", false);
pref("toolkit.telemetry.newProfilePing.enabled", false);
pref("toolkit.telemetry.updatePing.enabled", false);
pref("toolkit.telemetry.bhrPing.enabled", false);
pref("toolkit.telemetry.firstShutdownPing.enabled", false);
pref("toolkit.telemetry.shutdownPingSender.enabled", false);
pref("toolkit.coverage.opt-out", true);
pref("browser.ping-centre.telemetry", false);
pref("browser.newtabpage.activity-stream.feeds.telemetry", false);
pref("browser.newtabpage.activity-stream.telemetry", false);
pref("browser.newtabpage.activity-stream.telemetry.privatePing.enabled", false);
pref("browser.search.serpEventTelemetryCategorization.enabled", false);
pref("browser.tabs.crashReporting.sendReport", false);
pref("browser.crashReports.unsubmittedCheck.enabled", false);
pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
pref("app.normandy.enabled", false);
pref("app.normandy.api_url", "");
pref("app.shield.optoutstudies.enabled", false);
pref("nimbus.rollouts.enabled", false);
pref("extensions.getAddons.cache.enabled", false);
pref("extensions.htmlaboutaddons.recommendations.enabled", false);
pref("browser.discovery.enabled", false);

// No welcome pages, tips, accounts or shopping window. Odyssey opens where the person left it.
pref("termsofuse.bypassNotification", true);
pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
pref("startup.homepage_welcome_url", "");
pref("startup.homepage_override_url", "");
pref("browser.startup.homepage_override.mstone", "ignore");
pref("browser.aboutwelcome.enabled", false);
pref("browser.preonboarding.enabled", false);
pref("browser.startup.homepage", "about:blank");
pref("browser.startup.homepage.abouthome_cache.enabled", false);
pref("browser.startup.page", 3);
pref("browser.startup.preXulSkeletonUI", false);
pref("browser.startup.windowsLaunchOnLogin.enabled", false);
pref("browser.newtabpage.enabled", false);
pref("browser.newtab.preload", false);
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.newtabpage.activity-stream.showWeather", false);
pref("browser.newtabpage.activity-stream.feeds.system.topstories", false);
pref("browser.newtabpage.activity-stream.feeds.topsites", false);
pref("browser.newtabpage.activity-stream.discoverystream.enabled", false);
pref("browser.newtabpage.activity-stream.asrouter.providers.cfr", "null");
pref("browser.newtabpage.activity-stream.asrouter.providers.onboarding", "null");
pref("browser.newtabpage.activity-stream.asrouter.providers.message-groups", "null");
pref("browser.newtabpage.activity-stream.asrouter.providers.messaging-experiments", "null");
pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons", false);
pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features", false);
pref("browser.uitour.enabled", false);
pref("browser.preferences.moreFromMozilla", false);
pref("browser.preferences.aiControls", false);
pref("browser.contentblocking.report.show_mobile_app", false);
pref("browser.vpn_promo.enabled", false);
pref("browser.promo.focus.enabled", false);
pref("browser.promo.pin.enabled", false);
pref("browser.promo.cookiebanners.enabled", false);
pref("browser.privatebrowsing.vpnpromourl", "");
pref("identity.fxaccounts.enabled", false);
pref("signon.firefoxRelay.feature", "disabled");
pref("browser.shell.checkDefaultBrowser", false);
pref("browser.privateWindowSeparation.enabled", false);
pref("browser.profiles.enabled", false);
pref("browser.backup.enabled", false);
pref("browser.ipProtection.enabled", false);

// No chatbot, no page summaries, no guessing.
pref("browser.ml.enable", false);
pref("browser.ml.chat.enabled", false);
pref("browser.ml.chat.sidebar", false);
pref("browser.ml.chat.menu", false);
pref("browser.ml.chat.page", false);
pref("browser.ml.chat.shortcuts", false);
pref("browser.ml.linkPreview.enabled", false);
pref("browser.smartwindow.enabled", false);
pref("browser.tabs.groups.smart.enabled", false);
pref("browser.tabs.groups.smart.userEnabled", false);
pref("browser.urlbar.quicksuggest.enabled", false);
pref("browser.urlbar.suggest.quickactions", false);

// The window.
pref("browser.tabs.inTitlebar", 1);
pref("browser.tabs.firefox-view", false);
pref("browser.tabs.hoverPreview.enabled", false);
pref("browser.tabs.closeWindowWithLastTab", true);
pref("browser.ctrlTab.sortByRecentlyUsed", false);
pref("browser.link.open_newwindow.restriction", 0);
pref("browser.toolbars.bookmarks.visibility", "never");
pref("browser.bookmarks.restore_default_bookmarks", false);
pref("browser.download.alwaysOpenPanel", false);
pref("browser.download.manager.addToRecentDocs", false);
pref("extensions.pictureinpicture.enable_picture_in_picture_overrides", true);
pref("ui.key.menuAccessKeyFocuses", false);
pref("widget.windows.mica", false);
pref("browser.compactmode.show", false);
pref("browser.translations.automaticallyPopup", false);
pref("full-screen-api.warning.timeout", 2000);
pref("security.insecure_connection_text.enabled", false);

// Safer than Firefox's own starting point: a site is tried with https first, and trackers are kept out everywhere.
pref("dom.security.https_first", true);
pref("dom.security.https_first_schemeless", true);
pref("browser.contentblocking.category", "strict");
pref("network.http.referer.disallowCrossSiteRelaxingDefault.top_navigation", true);
pref("privacy.trackingprotection.enabled", true);
pref("privacy.trackingprotection.socialtracking.enabled", true);
pref("privacy.trackingprotection.emailtracking.enabled", true);
pref("privacy.query_stripping.enabled", true);
pref("privacy.query_stripping.enabled.pbmode", true);
pref("privacy.fingerprintingProtection", true);
pref("privacy.bounceTrackingProtection.mode", 1);

// What Odyssey keeps for itself.
pref("odyssey.engine", "google");
pref("odyssey.theme", "system");
pref("odyssey.imported", false);
pref("odyssey.update.url", "https://github.com/Lino-Roumat/odyssey/releases/latest/download/");

// pages about a problem have no drawing of Mozilla's fox
pref("browser.netError.illustration.enabled", false);
