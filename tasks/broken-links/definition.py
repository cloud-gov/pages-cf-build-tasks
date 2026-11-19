import os

from lib.task import BaseBuildTask
from lib.utils import run


class BuildTask(BaseBuildTask):
    def __init__(self):
        super().__init__(
            extra_args=[
                ['-t', '--target'],
                ['-b', '--buildid'],
                ['-o', '--owner'],
                ['-r', '--repository'],
                ['-c', '--config'],
            ],
        )

    def handler(self):
        """Scan target for broken links."""
        target = self.args['target']

        output_dir = '/build-task/output'
        os.makedirs(output_dir, exist_ok=True)

        self.logger.info(
            f'broken link scan on target: {target}'
        )

        run(
            [
                'node',
                'build-task/reporter/linkinator-runner.js',
                '--target',
                target,
                '--outputDir',
                output_dir,
            ],
            timeout=900,
            capture_output=True,
            logger=self.logger,
        )

        self.logger.info(
            f'broken link scan complete on target: {target}'
        )

        return dict(
            artifact=output_dir,
            message=None,

            # Deliberately left at 0 for the initial POC.
            # Once the task contract is proven, this can
            # potentially represent totalBrokenDestinations.
            count=0,
        )
