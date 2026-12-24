using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AccentSteps.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddDailyFeedbackUsage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "DailyFeedbackUsages",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    UsageDate = table.Column<DateOnly>(type: "date", nullable: false),
                    FeedbackCount = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DailyFeedbackUsages", x => new { x.UserId, x.UsageDate });
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DailyFeedbackUsages");
        }
    }
}
