const googleAuthService = require("../services/googleAuth.service");
const ApiError = require("../utils/ApiError");
const { sendSuccess } = require("../utils/response");

/**
 * POST /api/auth/google
 * Body: { access_token } (or Authorization: Bearer <access_token>)
 *
 * Verifies the Supabase session access token server-side, finds or creates
 * the user in the backend DB, and returns a backend JWT.
 */
const googleLogin = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        const bearerToken = authHeader?.startsWith("Bearer ")
            ? authHeader.slice(7).trim()
            : null;
        const accessToken = req.body?.access_token || bearerToken;

        if (!accessToken || typeof accessToken !== "string" || !accessToken.trim()) {
            throw new ApiError(400, "Supabase access token is required.");
        }

        const result = await googleAuthService.googleLogin({
            accessToken: accessToken.trim(),
        });

        return sendSuccess(res, 200, "Google login successful.", result);
    } catch (error) {
        next(error);
    }
};

module.exports = { googleLogin };
