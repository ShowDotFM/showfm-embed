/**
 * Where the booking form may send a guest, and how it compares sites.
 *
 * The form navigates only to an https address the booking host returned
 * with the accepted request. The notice names that address's host in ASCII
 * (the form the URL parser gives it), so a name written in another script
 * reads as it will appear in the address bar.
 *
 * Pure: no DOM work at import time.
 */

/** The address as a URL when it is https with no user name or password, else null. */
export function redirectTarget(value: string | null | undefined): URL | null {
	if (!value) return null;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' && !url.username && !url.password ? url : null;
	} catch {
		return null;
	}
}

/** Whether two hosts are the same site, ignoring one leading `www.` on each. */
export function sameSiteHost(first: string, second: string): boolean {
	const bare = (host: string) => host.toLowerCase().replace(/^www\./, '');
	return !!first && bare(first) === bare(second);
}

/** A link's address when it is an http(s) one, else null: the form links nowhere else. */
export function webAddress(value: string | null | undefined): string | null {
	if (!value) return null;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}
