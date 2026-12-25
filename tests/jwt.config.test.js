
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const jwtUtilityPath = path.resolve(
    __dirname,
    "../dist/utils/jwt.js"
);

function loadJwtUtility(expiration) {
    const env = {
        ...process.env,
        JWT_SECRET: "test-secret-for-configuration",
    };

    if (expiration === undefined) {
        delete env.JWT_EXPIRES_IN;
    } else {
        env.JWT_EXPIRES_IN = expiration;
    }

    return spawnSync(
        process.execPath,
        [
            "-e",
            `require(${JSON.stringify(jwtUtilityPath)})`,
        ],
        {
            env,
            encoding: "utf8",
        }
    );
}

describe("JWT configuration", () => {
    test.each(["15m", "1h", "1d", "7d"])(
        "accepts valid expiration value: %s",
        (expiration) => {
            const result = loadJwtUtility(expiration);

            expect(result.status).toBe(0);
            expect(result.stderr).not.toContain(
                "JWT_EXPIRES_IN must be a valid positive duration"
            );
        }
    );

    test.each(["invalid", "0s", "-1d"])(
        "rejects invalid expiration value: %s",
        (expiration) => {
            const result = loadJwtUtility(expiration);

            expect(result.status).not.toBe(0);
            expect(result.stderr).toContain(
                "JWT_EXPIRES_IN must be a valid positive duration"
            );
        }
    );

    test("defaults to 1d when expiration is missing", () => {
        const result = loadJwtUtility(undefined);

        expect(result.status).toBe(0);
    });

    test("rejects startup when JWT_SECRET is missing", () => {
        const env = { ...process.env };
        delete env.JWT_SECRET;
        env.JWT_EXPIRES_IN = "1d";

        const result = spawnSync(
            process.execPath,
            [
                "-e",
                `require(${JSON.stringify(jwtUtilityPath)})`,
            ],
            {
                env,
                encoding: "utf8",
            }
        );

        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain(
            "JWT_SECRET is not configured"
        );
    });
});
