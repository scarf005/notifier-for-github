import test from 'ava';

import * as notifications from '../source/lib/notifications-service.js';
import * as api from '../source/lib/api.js';
import { fakeFetch } from './util.js';

test.beforeEach(t => {
	const mockNotifications = [
		{
			id: '1',
			subject: {
				title: 'version packages',
				type: 'PullRequest'
			},
			repository: {
				full_name: 'user/repo'
			},
			reason: 'review_requested'
		},
		{
			id: '2',
			subject: {
				title: 'Fix critical bug in authentication',
				type: 'PullRequest'
			},
			repository: {
				full_name: 'user/repo'
			},
			reason: 'review_requested'
		},
		{
			id: '3',
			subject: {
				title: 'dependabot[bot]: Bump lodash from 4.17.15 to 4.17.21',
				type: 'PullRequest'
			},
			repository: {
				full_name: 'user/repo'
			},
			reason: 'review_requested'
		},
		{
			id: '4',
			subject: {
				title: 'Add new feature for user management',
				type: 'PullRequest'
			},
			repository: {
				full_name: 'user/repo'
			},
			reason: 'review_requested'
		}
	];

	t.context.mockNotifications = mockNotifications;

	// Mock the fetch to return our test notifications
	global.fetch = fakeFetch({
		body: mockNotifications,
		headers: {
			'X-Poll-Interval': '60',
			'Last-Modified': 'Wed, 21 Oct 2015 07:28:00 GMT',
			'Link': null
		}
	});

	browser.flush();
	browser.storage.local.get.resolves({});
	browser.notifications.create.resolves('notification-id');
	browser.permissions.contains.resolves(true);
	browser.runtime.getURL.returns('icon-notif.png');
	browser.runtime.sendMessage.resolves();
});

test.serial('checkNotifications filters out notifications matching regex pattern', async t => {
	browser.storage.sync.get.callsFake((key, cb) => {
		cb({
			options: {
				token: 'a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6g7h8i9j0',
				rootUrl: 'https://api.github.com/',
				regexFilter: 'version packages|dependabot\\[bot\\]',
				showDesktopNotif: true,
				playNotifSound: false,
				filterNotifications: false
			}
		});
	});

	await notifications.checkNotifications();

	// Should only show 2 notifications (filtered out "version packages" and "dependabot[bot]")
	t.is(browser.notifications.create.callCount, 2);

	// Verify the right notifications were shown
	const createCalls = browser.notifications.create.getCalls();
	const shownTitles = createCalls.map(call => call.args[ 1 ].title);

	t.true(shownTitles.includes('Fix critical bug in authentication'));
	t.true(shownTitles.includes('Add new feature for user management'));
	t.false(shownTitles.includes('version packages'));
	t.false(shownTitles.includes('dependabot[bot]: Bump lodash from 4.17.15 to 4.17.21'));
});

test.serial('checkNotifications handles invalid regex patterns gracefully', async t => {
	// Mock options storage with invalid regex
	browser.storage.sync.get.callsFake((key, cb) => {
		cb({
			options: {
				token: 'a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6g7h8i9j0',
				rootUrl: 'https://api.github.com/',
				regexFilter: '[invalid regex pattern',
				showDesktopNotif: true,
				playNotifSound: false,
				filterNotifications: false
			}
		});
	});

	await notifications.checkNotifications();

	// Should show all notifications when regex is invalid
	t.is(browser.notifications.create.callCount, 4);
});

test.serial('checkNotifications works when regex filter is empty', async t => {
	// Mock options storage with empty regex filter
	browser.storage.sync.get.callsFake((key, cb) => {
		cb({
			options: {
				token: 'a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6g7h8i9j0',
				rootUrl: 'https://api.github.com/',
				regexFilter: '',
				showDesktopNotif: true,
				playNotifSound: false,
				filterNotifications: false
			}
		});
	});

	await notifications.checkNotifications();

	// Should show all notifications when regex is empty
	t.is(browser.notifications.create.callCount, 4);
});

test.serial('getNotificationCount applies regex filter when set', async t => {
	// Mock options storage with regex filter
	browser.storage.sync.get.callsFake((key, cb) => {
		cb({
			options: {
				token: 'a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6g7h8i9j0',
				rootUrl: 'https://api.github.com/',
				regexFilter: 'version packages|dependabot\\[bot\\]'
			}
		});
	});

	const result = await api.getNotificationCount();

	// Should return count of 2 (filtered out 2 notifications)
	t.is(result.count, 2);
	t.is(result.interval, 60);
});

test.serial('getNotificationCount uses efficient method when no regex filter', async t => {
	// Mock options storage without regex filter
	browser.storage.sync.get.callsFake((key, cb) => {
		cb({
			options: {
				token: 'a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6g7h8i9j0',
				rootUrl: 'https://api.github.com/',
				regexFilter: ''
			}
		});
	});

	// Mock fetch to return paginated response
	global.fetch = fakeFetch({
		body: [ t.context.mockNotifications[ 0 ] ], // Only first notification
		headers: {
			'X-Poll-Interval': '60',
			'Last-Modified': 'Wed, 21 Oct 2015 07:28:00 GMT',
			'Link': '<https://api.github.com/notifications?page=2>; rel="next", <https://api.github.com/notifications?page=5>; rel="last"'
		}
	});

	const result = await api.getNotificationCount();

	// Should use efficient method and return count from pagination
	t.is(result.count, 5); // From the mocked "last" page number
	t.is(result.interval, 60);
});
