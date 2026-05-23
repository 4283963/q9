import { Command } from '@oclif/core';
export default class StatusCommand extends Command {
    static description: string;
    static examples: string[];
    static flags: {
        logs: import("@oclif/core/lib/interfaces").BooleanFlag<boolean>;
        limit: import("@oclif/core/lib/interfaces").OptionFlag<number, import("@oclif/core/lib/interfaces").CustomOptions>;
        preparations: import("@oclif/core/lib/interfaces").BooleanFlag<boolean>;
        mints: import("@oclif/core/lib/interfaces").BooleanFlag<boolean>;
        failed: import("@oclif/core/lib/interfaces").BooleanFlag<boolean>;
        'db-path': import("@oclif/core/lib/interfaces").OptionFlag<string, import("@oclif/core/lib/interfaces").CustomOptions>;
    };
    run(): Promise<void>;
}
