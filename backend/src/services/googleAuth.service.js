const crypto = require("crypto");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const ROLES = require("../constants/roles");
const authRepository = require("../repositories/auth.repository");
const departmentRepository = require("../repositories/department.repository");
const ApiError = require("../utils/ApiError");

/**
 * Verify a Supabase access token against Supabase Auth and return the user object.
 */
const verifySupabaseUser = async (accessToken) => {
    const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, "");
    const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
        throw new ApiError(503, "Google authentication is not configured on the server.");
    }

    let response;
    try {
        response = await fetch(`${supabaseUrl}/auth/v1/user`, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                apikey: supabaseAnonKey,
            },
        });
    } catch {
        throw new ApiError(502, "Unable to verify Google session with authentication provider.");
    }

    if (!response.ok) {
        throw new ApiError(401, "Invalid or expired Google authentication session.");
    }

    const supabaseUser = await response.json().catch(() => null);
    if (!supabaseUser?.email) {
        throw new ApiError(401, "Verified Google account email is missing.");
    }

    if (supabaseUser.user_metadata?.email_verified === false) {
        throw new ApiError(403, "Google account email is not verified.");
    }

    return supabaseUser;
};

const extractNames = (supabaseUser) => {
    const meta = supabaseUser.user_metadata || {};
    const emailLocalPart = supabaseUser.email.split("@")[0] || "Google";

    if (meta.given_name) {
        return {
            firstName: meta.given_name.trim() || emailLocalPart,
            lastName: (meta.family_name || "").trim(),
        };
    }

    const fullName = (meta.full_name || meta.name || "").trim();
    if (!fullName) {
        return { firstName: emailLocalPart, lastName: "" };
    }

    const parts = fullName.split(/\s+/);
    return {
        firstName: parts[0] || emailLocalPart,
        lastName: parts.slice(1).join(" "),
    };
};

const resolveDefaultDepartmentId = async () => {
    const departments = await departmentRepository.getAllDepartments();
    if (!departments || departments.length === 0) {
        throw new ApiError(500, "No departments are configured for user registration.");
    }
    return departments[0].department_id;
};

/**
 * Handle Google OAuth login using a verified Supabase access token.
 * - If the user already exists (by email), validate active status and issue a JWT.
 * - If the user does NOT exist, auto-register them as a Student (role_id = 6)
 *   with a random password, then issue a JWT.
 */
const googleLogin = async ({ accessToken }) => {
    const supabaseUser = await verifySupabaseUser(accessToken);
    const email = supabaseUser.email.trim().toLowerCase();

    let user = await authRepository.findUserByEmail(email);

    if (user && user.is_active === false) {
        throw new ApiError(403, "Your account has been deactivated. Please contact an administrator.");
    }

    if (!user) {
        const departmentId = await resolveDefaultDepartmentId();
        const { firstName, lastName } = extractNames(supabaseUser);
        const randomPassword = crypto.randomBytes(32).toString("hex");
        const hashedPassword = await bcrypt.hash(randomPassword, 10);

        user = await authRepository.createUser({
            department_id: departmentId,
            role_id: ROLES.STUDENT,
            first_name: firstName,
            last_name: lastName,
            email,
            password_hash: hashedPassword,
            gender: "Other",
            student_id: null,
            employee_id: null,
        });
    }

    const token = jwt.sign(
        {
            user_id: user.user_id,
            role_id: user.role_id,
            email: user.email,
        },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN }
    );

    return {
        token,
        user: {
            user_id: user.user_id,
            first_name: user.first_name,
            last_name: user.last_name,
            email: user.email,
            role_id: user.role_id,
        },
    };
};

module.exports = { googleLogin };
