package io.github.z0zero.ledgerx.sandbox.simulation;

import java.net.http.HttpRequest;

/**
 * A request that is ready to be sent.
 *
 * @param http the real request with its access token, which must never be stored or returned
 * @param shown the same request as the result shows it
 */
record PreparedRequest(PlannedRequest planned, HttpRequest http, SentRequest shown) {}
