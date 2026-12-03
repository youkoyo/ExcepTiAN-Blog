"""Poll the site's editorial schedule in a process separate from HTTP workers."""

from time import sleep

from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections
from django.utils import timezone

from assistant.editorial import configure_identity, run_due
from assistant.editorial_provider import EditorialFailure


class Command(BaseCommand):
    help = "Initialize the editorial account or run the daily publishing schedule."

    def add_arguments(self, parser):
        flags = parser.add_mutually_exclusive_group()
        flags.add_argument(
            "--init",
            action="store_true",
            help="Prepare the author without contacting DeepSeek.",
        )
        flags.add_argument(
            "--watch",
            action="store_true",
            help="Check for due work once every 30 seconds.",
        )
        flags.add_argument(
            "--retry-no-sources",
            action="store_true",
            help="Manually retry today's failed run only if it lacked recent sources.",
        )

    def handle(self, *args, **options):
        if options["init"]:
            try:
                configure_identity()
            except EditorialFailure as exc:
                raise CommandError(str(exc)) from exc
            self.stdout.write("Editorial identity ready.")
            return
        if not options["watch"]:
            retried = options["retry_no_sources"]
            started = run_due(timezone.now(), retry_no_sources=retried)
            if retried:
                self.stdout.write(
                    "Retry finished. Check the editorial run record."
                    if started
                    else "No eligible no-recent-sources failure to retry today."
                )
            return
        self.stdout.write("Editorial scheduler is watching.")
        try:
            while True:
                close_old_connections()
                run_due(timezone.now())
                sleep(30)
        except KeyboardInterrupt:
            self.stdout.write("Editorial scheduler stopped.")
