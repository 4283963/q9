import { Command } from '@oclif/core';
export default class MintCommand extends Command {
    static description: string;
    static examples: string[];
    static flags: {
        to: import("@oclif/core/lib/interfaces").OptionFlag<string, import("@oclif/core/lib/interfaces").CustomOptions>;
        'preparation-id': import("@oclif/core/lib/interfaces").OptionFlag<string, import("@oclif/core/lib/interfaces").CustomOptions>;
        retry: import("@oclif/core/lib/interfaces").BooleanFlag<boolean>;
        status: import("@oclif/core/lib/interfaces").BooleanFlag<boolean>;
        'db-path': import("@oclif/core/lib/interfaces").OptionFlag<string, import("@oclif/core/lib/interfaces").CustomOptions>;
    };
    run(): Promise<void>;
    private retryFailed;
    private showStatus;
    private printMintResult;
}
